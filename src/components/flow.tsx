"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createTracker, durationBucket } from "@/lib/analytics";
import type { Profile, ProfileKey } from "@/lib/profile";
import { needsAttention, Review } from "./review";
import { Results } from "./results";
import { Upload, type UploadError } from "./upload";

type Stage = "upload" | "review" | "results";
const STAGES: [Stage, string][] = [
  ["upload", "Upload"],
  ["review", "Review"],
  ["results", "Matches"],
];

interface Confirmed {
  profile: Profile;
  revision: number;
  asOf: string;
}

const keysOf = (p: Profile) => Object.keys(p) as ProfileKey[];

export function Flow() {
  const [stage, setStage] = useState<Stage>("upload");
  const [draft, setDraft] = useState<Profile | null>(null);
  const [baseline, setBaseline] = useState<Profile | null>(null);
  const [confirmed, setConfirmed] = useState<Confirmed | null>(null);
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<UploadError | null>(null);
  const [focusField, setFocusField] = useState<ProfileKey | null>(null);
  const [applyTn, setApplyTn] = useState(true);
  const [track] = useState(() => createTracker());
  const request = useRef<AbortController | null>(null);
  const main = useRef<HTMLElement>(null);
  const firstRender = useRef(true);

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
  }, [stage, focusField]);

  async function upload(file: File) {
    if (busy) return;
    const controller = new AbortController();
    request.current = controller;
    const attemptId = crypto.randomUUID();
    const start = performance.now();
    const finish = (outcome: "success" | "partial" | "rejected" | "failed", flaggedCount = 0) =>
      track("extraction_finished", {
        attemptId,
        outcome,
        durationBucket: durationBucket(performance.now() - start),
        flaggedCount,
      });
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("cv", file);
      const res = await fetch("/api/extract", { method: "POST", body: form, signal: controller.signal });
      const body = await res.json();
      // A cancelled or superseded read must never replace newer work.
      if (request.current !== controller) return;
      if (!res.ok) {
        finish(body.error.retryable ? "failed" : "rejected");
        setError(body.error);
        return;
      }
      const profile = body.profile as Profile;
      finish(body.notice ? "partial" : "success", keysOf(profile).filter((k) => profile[k].state === "needs_review").length);
      setDraft(profile);
      setBaseline(profile);
      setConfirmed(null);
      setNotice(body.notice);
      setApplyTn(true);
      setFocusField(null);
      setStage("review");
    } catch {
      if (request.current !== controller) return;
      finish("failed");
      setError({ message: "We couldn't reach the server. Check your connection and try again.", retryable: true });
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  function cancel() {
    const c = request.current;
    request.current = null;
    c?.abort();
    setBusy(false);
  }

  function confirm() {
    if (!draft || !baseline) return;
    // Approving accepts what was read clearly. Flags left open stay unknown to scoring.
    const profile = structuredClone(draft);
    for (const k of keysOf(profile)) if (profile[k].state === "extracted") profile[k].state = "confirmed";
    const revision = (confirmed?.revision ?? 0) + 1;
    track("profile_confirmed", {
      revision,
      editedCount: keysOf(draft).filter((k) => JSON.stringify(draft[k].value) !== JSON.stringify(baseline[k].value)).length,
      unresolvedCount: keysOf(draft).filter((k) => needsAttention(k, draft[k].state)).length,
    });
    setDraft(profile);
    setBaseline(profile);
    setConfirmed({ profile, revision, asOf: new Date().toISOString().slice(0, 7) });
    setFocusField(null);
    setStage("results");
  }

  function discard() {
    if (!confirmed) return;
    setDraft(confirmed.profile);
    setFocusField(null);
    setStage("results");
  }

  const current = STAGES.findIndex(([s]) => s === stage);

  return (
    <div className="mx-auto max-w-4xl px-4 pb-16 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4 py-6">
        <Image src="/physicianx-logo-white.svg" alt="PhysicianX" width={140} height={28} priority className="h-7 w-auto" />
        <ol className="flex gap-4 text-sm" aria-label="Progress">
          {STAGES.map(([s, label], i) => (
            <li
              key={s}
              aria-current={s === stage ? "step" : undefined}
              className={i === current ? "border-b-2 border-brand-soft pb-1 font-medium" : "pb-1 text-muted"}
            >
              {i + 1}. {label}
            </li>
          ))}
        </ol>
      </header>
      <main ref={main}>
        {stage === "upload" && <Upload busy={busy} error={error} onFile={upload} onCancel={cancel} />}
        {stage === "review" && draft && (
          <Review
            profile={draft}
            notice={notice}
            isUpdate={!!confirmed}
            hasChanges={!!confirmed && draft !== confirmed.profile}
            openField={focusField}
            onChange={(key, f) => setDraft((d) => d && { ...d, [key]: f })}
            onConfirm={confirm}
            onDiscard={discard}
            onStartOver={() => {
              setFocusField(null);
              setStage("upload");
            }}
          />
        )}
        {stage === "results" && confirmed && (
          <Results
            {...confirmed}
            applyTn={applyTn}
            onApplyTn={setApplyTn}
            onOpen={(r, rank) =>
              track("match_explanation_opened", {
                revision: confirmed.revision,
                syntheticJobId: r.jobId,
                rank,
                status: r.status,
              })
            }
            onEdit={(key) => {
              setFocusField(key ?? null);
              setStage("review");
            }}
          />
        )}
      </main>
    </div>
  );
}
