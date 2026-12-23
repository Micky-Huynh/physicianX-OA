"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createTracker, durationBucket } from "@/lib/analytics";
import { buildMatchExport, exportFileName, type ExportInput } from "@/lib/match-export";
import type { Profile, ProfileKey } from "@/lib/profile";
import { Button } from "@/components/ui/button";
import { needsAttention, Review } from "./review";
import { Results } from "./results";
import { isUpToDate, Upload, type Confirmed, type CvEntry } from "./upload";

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
  const patch = (id: string, change: Partial<CvEntry>) => setCvs((all) => all.map((c) => (c.id === id ? { ...c, ...change } : c)));
  // Unsaved edits must be applied or discarded before matches can be shown again.
  const available: Record<Stage, boolean> = {
    upload: true,
    review: !busy && !!active?.draft,
    results: !busy && !!active && isUpToDate(active),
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

  const open = (cv: CvEntry) => {
    setActiveId(cv.id);
    go(isUpToDate(cv) ? "results" : "review");
  };

  /** Reads new files straight away. Adding one that failed or was cancelled reads it again; adding one we've read opens it. */
  function add(files: File[]) {
    if (busy) return;
    const same = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
    const known = cvs.filter((c) => files.some((f) => same(c.file, f)));
    const added = files
      .filter((f) => !known.some((c) => same(c.file, f)))
      .map((file): CvEntry => ({ id: crypto.randomUUID(), file, status: "queued", applyTn: true }));
    const batch = [...known.filter((c) => c.status !== "read"), ...added];
    if (batch.length) {
      // Older failures give way to the new attempt.
      setCvs((all) => [...all.filter((c) => c.status !== "failed" || batch.includes(c)), ...added]);
      void send(batch);
    } else if (known.length === 1) open(known[0]);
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
        patch(cv.id, { status: "failed", error: body.error.message, canRetry: body.error.retryable });
        return false;
      }
      const profile = body.profile as Profile;
      finish(body.notice ? "partial" : "success", keysOf(profile).filter((k) => profile[k].state === "needs_review").length);
      patch(cv.id, { status: "read", draft: profile, baseline: profile, notice: body.notice });
      return true;
    } catch {
      if (request.current !== controller) return false;
      finish("failed");
      patch(cv.id, { status: "failed", canRetry: true, error: "We couldn't reach the server. Check your connection and try again." });
      return false;
    }
  }

  async function send(batch: CvEntry[]) {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    for (const cv of batch) patch(cv.id, { status: "queued", error: undefined });
    // One at a time, to stay inside free-tier rate limits.
    let firstRead: string | null = null;
    for (const cv of batch) {
      if (await read(cv, controller)) firstRead ??= cv.id;
      if (request.current !== controller) return;
    }
    request.current = null;
    setBusy(false);
    if (firstRead) {
      setActiveId(firstRead);
      go("review");
    }
  }

  function cancel() {
    const c = request.current;
    request.current = null;
    c?.abort();
    setBusy(false);
    // They stay listed, but nothing is sent again until someone asks.
    setCvs((all) => all.map((cv) => (cv.status === "queued" || cv.status === "reading" ? { ...cv, status: "unread" } : cv)));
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

  const failedCount = cvs.filter((c) => c.status === "failed").length;
  const current = STAGES.findIndex(([s]) => s === view);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-5">
        <Image src="/physicianx-logo-white.svg" alt="PhysicianX" width={190} height={28} priority className="h-7 w-auto" />
        <ol className="flex flex-wrap gap-1 rounded-[1.75rem] border border-line bg-white/5 p-1 text-sm" aria-label="Progress">
          {STAGES.map(([s, label], i) => (
            <li key={s}>
              <Button
                variant={i === current ? "default" : "ghost"}
                disabled={!available[s]}
                aria-current={s === view ? "step" : undefined}
                onClick={() => s !== view && go(s)}
                className="px-4 font-medium disabled:opacity-60"
              >
                {label}
              </Button>
            </li>
          ))}
        </ol>
      </header>
      <main ref={main}>
        {view === "upload" && (
          <Upload
            cvs={cvs}
            busy={busy}
            onAdd={add}
            onRetry={() => void send(cvs.filter((c) => c.status === "failed" && c.canRetry))}
            onRead={(batch) => void send(batch)}
            onOpen={open}
            onRemove={(id) => {
              setCvs((all) => all.filter((c) => c.id !== id));
              if (id === activeId) setActiveId(null);
            }}
            onCancel={cancel}
          />
        )}
        {view !== "upload" && active && (
          <div className="flex flex-wrap items-center gap-x-3 pt-4 text-sm">
            <p className="min-w-0 break-all text-muted-foreground">{active.file.name}</p>
            <Button variant="link" className="px-0" onClick={() => go("upload")}>
              Change CV
            </Button>
            {failedCount > 0 && (
              <p role="status" className="pb-3 text-warn">
                {failedCount === 1 ? "1 other CV" : `${failedCount} other CVs`} couldn&apos;t be read. Choose Change CV to see why.
              </p>
            )}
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
