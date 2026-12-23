"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createTracker, durationBucket } from "@/lib/analytics";
import { buildMatchExport, exportFileName, type ExportInput } from "@/lib/match-export";
import type { Profile, ProfileKey } from "@/lib/profile";
import { needsAttention, Review } from "./review";
import { Results } from "./results";
import { Upload, type Confirmed, type CvEntry } from "./upload";

type Stage = "upload" | "review" | "results";
const STAGES: [Stage, string][] = [
  ["upload", "Upload"],
  ["review", "Review"],
  ["results", "Matches"],
];

const keysOf = (p: Profile) => Object.keys(p) as ProfileKey[];

export function Flow() {
  const [stage, setStage] = useState<Stage>("upload");
  const [cvs, setCvs] = useState<CvEntry[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [focusField, setFocusField] = useState<ProfileKey | null>(null);
  const [track] = useState(() => createTracker());
  const request = useRef<AbortController | null>(null);
  const main = useRef<HTMLElement>(null);
  const firstRender = useRef(true);
  // Shared by all CVs, so analytics can tell their revisions apart.
  const revisions = useRef(0);
  // Saves run one after another, so an older result can never overwrite a newer one.
  const saves = useRef<Promise<void>>(Promise.resolve());

  const active = cvs.find((c) => c.id === activeId);
  const patch = (id: string, change: Partial<CvEntry>) =>
    setCvs((all) => all.map((c) => (c.id === id ? { ...c, ...change } : c)));
  // Unsaved edits must be applied or discarded before matches can be shown again.
  const available: Record<Stage, boolean> = {
    upload: true,
    review: !busy && !!active?.draft,
    results: !busy && !!active?.confirmed && active.draft === active.confirmed.profile,
  };
  const view: Stage = available[stage] ? stage : stage === "results" && available.review ? "review" : "upload";
  const go = (next: Stage, field: ProfileKey | null = null) => {
    // Lets the browser's Back and Forward buttons move between steps.
    if (next !== view) window.history.pushState({ stage: next }, "");
    setFocusField(field);
    setStage(next);
  };

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      if (request.current) return; // Stay put while CVs are being read.
      setFocusField(null);
      setStage((e.state?.stage as Stage | undefined) ?? "upload");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const target = focusField && document.getElementById(`field-${focusField}`);
    if (target) {
      target.scrollIntoView({ block: "center" });
      target.focus({ preventScroll: true });
    } else {
      window.scrollTo(0, 0);
      main.current?.querySelector("h1")?.focus({ preventScroll: true });
    }
  }, [view, focusField]);

  function add(files: File[]) {
    const same = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
    setCvs((all) => [
      ...all,
      ...files
        .filter((f) => !all.some((c) => same(c.file, f)))
        .map((file): CvEntry => ({ id: crypto.randomUUID(), file, status: "ready", selected: true, applyTn: true })),
    ]);
  }

  /** Returns true if the CV was read. */
  async function read(cv: CvEntry, controller: AbortController): Promise<boolean> {
    const attemptId = crypto.randomUUID();
    const start = performance.now();
    const finish = (outcome: "success" | "partial" | "rejected" | "failed", flaggedCount = 0) =>
      track("extraction_finished", {
        attemptId,
        outcome,
        durationBucket: durationBucket(performance.now() - start),
        flaggedCount,
      });
    patch(cv.id, { status: "reading", error: undefined });
    try {
      const form = new FormData();
      form.set("cv", cv.file);
      const res = await fetch("/api/extract", { method: "POST", body: form, signal: controller.signal });
      const body = await res.json();
      // A cancelled read must never replace newer work.
      if (request.current !== controller) return false;
      if (!res.ok) {
        finish(body.error.retryable ? "failed" : "rejected");
        // Leave it ticked only if sending the same file again could work.
        patch(cv.id, { status: "ready", error: body.error.message, selected: body.error.retryable });
        return false;
      }
      const profile = body.profile as Profile;
      finish(body.notice ? "partial" : "success", keysOf(profile).filter((k) => profile[k].state === "needs_review").length);
      patch(cv.id, { status: "read", draft: profile, baseline: profile, notice: body.notice });
      return true;
    } catch {
      if (request.current !== controller) return false;
      finish("failed");
      patch(cv.id, { status: "ready", error: "We couldn't reach the server. Check your connection and try again." });
      return false;
    }
  }

  async function send() {
    const batch = cvs.filter((c) => c.status === "ready" && c.selected);
    if (busy || !batch.length) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    for (const cv of batch) patch(cv.id, { status: "queued", error: undefined });
    // One at a time, to stay inside free-tier rate limits.
    const done: string[] = [];
    for (const cv of batch) {
      if (await read(cv, controller)) done.push(cv.id);
      if (request.current !== controller) return;
    }
    request.current = null;
    setBusy(false);
    if (done.length) setActiveId(done[0]);
    // With a single CV there is nothing to choose, so go straight to review.
    if (batch.length === 1 && done.length === 1) go("review");
  }

  function cancel() {
    const c = request.current;
    request.current = null;
    c?.abort();
    setBusy(false);
    setCvs((all) => all.map((cv) => (cv.status === "queued" || cv.status === "reading" ? { ...cv, status: "ready" } : cv)));
  }

  const exportInput = (cv: CvEntry, confirmed: Confirmed, applyTn: boolean): ExportInput => ({
    cvId: cv.id,
    cvName: cv.file.name,
    applyTn,
    ...confirmed,
  });

  function save(cv: CvEntry, confirmed: Confirmed, applyTn: boolean) {
    patch(cv.id, { saved: "saving" });
    saves.current = saves.current.then(async () => {
      try {
        const res = await fetch("/api/matches", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(exportInput(cv, confirmed, applyTn)),
        });
        if (!res.ok) throw new Error();
        patch(cv.id, { saved: { file: (await res.json()).file } });
      } catch {
        patch(cv.id, { saved: "failed" });
      }
    });
  }

  function download(cv: CvEntry, confirmed: Confirmed) {
    const data = buildMatchExport(exportInput(cv, confirmed, cv.applyTn), new Date().toISOString());
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = exportFileName({ cvId: cv.id, cvName: cv.file.name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function confirm() {
    if (!active?.draft || !active.baseline) return;
    const { draft, baseline } = active;
    // Approving accepts what was read clearly. Flags left open stay unknown to scoring.
    const profile = structuredClone(draft);
    for (const k of keysOf(profile)) if (profile[k].state === "extracted") profile[k].state = "confirmed";
    const revision = ++revisions.current;
    track("profile_confirmed", {
      revision,
      editedCount: keysOf(draft).filter((k) => JSON.stringify(draft[k].value) !== JSON.stringify(baseline[k].value)).length,
      unresolvedCount: keysOf(draft).filter((k) => needsAttention(k, draft[k].state)).length,
    });
    const confirmed = { profile, revision, asOf: new Date().toISOString().slice(0, 7) };
    patch(active.id, { draft: profile, baseline: profile, confirmed });
    save(active, confirmed, active.applyTn);
    go("results");
  }

  function discard() {
    if (!active?.confirmed) return;
    patch(active.id, { draft: active.confirmed.profile });
    go("results");
  }

  const current = STAGES.findIndex(([s]) => s === view);

  return (
    <div className="mx-auto max-w-4xl px-4 pb-16 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4 py-6">
        <Image src="/physicianx-logo-white.svg" alt="PhysicianX" width={140} height={28} priority className="h-7 w-auto" />
        <ol className="flex gap-4 text-sm" aria-label="Progress">
          {STAGES.map(([s, label], i) => (
            <li key={s}>
              <button
                type="button"
                disabled={!available[s]}
                aria-current={s === view ? "step" : undefined}
                onClick={() => s !== view && go(s)}
                className={`min-h-11 border-b-2 disabled:opacity-60 ${i === current ? "border-brand-soft font-medium" : "border-transparent text-muted enabled:hover:text-white"}`}
              >
                {i + 1}. {label}
              </button>
            </li>
          ))}
        </ol>
      </header>
      <main ref={main}>
        {view === "upload" && (
          <Upload
            cvs={cvs}
            activeId={activeId}
            busy={busy}
            onAdd={add}
            onSelect={(id, selected) => patch(id, { selected })}
            onUse={setActiveId}
            onRemove={(id) => {
              setCvs((all) => all.filter((c) => c.id !== id));
              if (id === activeId) setActiveId(null);
            }}
            onSend={send}
            onCancel={cancel}
            onContinue={() => active && go(active.confirmed && active.draft === active.confirmed.profile ? "results" : "review")}
          />
        )}
        {view !== "upload" && active && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
            <p className="min-w-0 break-all text-muted">Using {active.file.name}</p>
            <button type="button" className="btn btn-quiet" onClick={() => go("upload")}>
              Change CV
            </button>
          </div>
        )}
        {view === "review" && active?.draft && (
          <Review
            key={active.id}
            profile={active.draft}
            notice={active.notice}
            isUpdate={!!active.confirmed}
            hasChanges={!!active.confirmed && active.draft !== active.confirmed.profile}
            openField={focusField}
            onChange={(key, f) =>
              setCvs((all) => all.map((c) => (c.id === active.id && c.draft ? { ...c, draft: { ...c.draft, [key]: f } } : c)))
            }
            onConfirm={confirm}
            onDiscard={discard}
          />
        )}
        {view === "results" && active?.confirmed && (
          <Results
            key={active.id}
            {...active.confirmed}
            applyTn={active.applyTn}
            onApplyTn={(applyTn) => {
              patch(active.id, { applyTn });
              save(active, active.confirmed!, applyTn);
            }}
            saved={active.saved}
            onDownload={() => download(active, active.confirmed!)}
            onOpen={(r, rank) =>
              track("match_explanation_opened", {
                revision: active.confirmed!.revision,
                syntheticJobId: r.jobId,
                rank,
                status: r.status,
              })
            }
            onEdit={(key) => go("review", key ?? null)}
          />
        )}
      </main>
    </div>
  );
}
