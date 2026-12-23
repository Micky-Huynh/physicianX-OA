"use client";

import { useMemo, useState } from "react";
import { jobs } from "@/lib/jobs";
import { matchAll, type MatchResult, type MatchStatus, type Requirement } from "@/lib/matching";
import type { Profile, ProfileKey } from "@/lib/profile";
import type { CvEntry } from "./upload";

const STATUS: Record<MatchStatus, [string, string]> = {
  listed_requirements_met: ["Meets listed requirements", "text-good"],
  needs_confirmation: ["Needs a detail from you", "text-warn"],
  gap: ["Has a blocker", "text-bad"],
};
const GAP_NAMES: Record<Requirement["key"], string> = {
  specialty: "specialty",
  board: "board status",
  licence: "state licence",
  visa: "visa support",
  fellowship: "fellowship",
  experience: "years of experience",
};
const byId = new Map(jobs.map((j) => [j.id, j]));

interface Props {
  profile: Profile;
  asOf: string;
  applyTn: boolean;
  onApplyTn: (on: boolean) => void;
  saved: CvEntry["saved"];
  onDownload: () => void;
  onOpen: (r: MatchResult, rank: number) => void;
  onEdit: (key?: ProfileKey) => void;
}

export function Results({ profile, asOf, applyTn, onApplyTn, saved, onDownload, onOpen, onEdit }: Props) {
  const results = useMemo(() => matchAll(profile, jobs, { applyTn, asOf }), [profile, applyTn, asOf]);
  const count = (s: MatchStatus) => results.filter((r) => r.status === s).length;
  const meets = count("listed_requirements_met");
  const details = count("needs_confirmation");
  const blocked = count("gap");
  const needsTn = profile.visaNeeds.value?.includes("tn");

  // Gaps in the physician's own specialty are the ones worth acting on.
  const gaps = new Map<Requirement["key"], { n: number; field: ProfileKey }>();
  for (const r of results) {
    if (r.requirements.find((q) => q.key === "specialty")?.verdict !== "met") continue;
    for (const q of r.requirements)
      if (q.verdict !== "met") gaps.set(q.key, { n: (gaps.get(q.key)?.n ?? 0) + 1, field: q.field });
  }
  const topGaps = [...gaps].sort((a, b) => b[1].n - a[1].n).slice(0, 3);

  return (
    <section className="py-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 tabIndex={-1} className="text-3xl font-semibold tracking-tight">
            Your matches
          </h1>
          <p role="status" className="mt-2 text-muted">
            {`All 12 roles: ${meets} ${meets === 1 ? "meets" : "meet"} the listed requirements, ${details} ${details === 1 ? "needs" : "need"} a detail from you, ${blocked} ${blocked === 1 ? "has" : "have"} a blocker.`}
          </p>
        </div>
        <button type="button" className="btn btn-quiet" onClick={() => onEdit()}>
          Edit profile
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <button type="button" className="btn btn-quiet" onClick={onDownload}>
          Download JSON
        </button>
        <p role="status" className={`min-w-0 break-all ${saved === "failed" ? "text-bad" : "text-muted"}`}>
          {saved === "failed"
            ? "We couldn't save these matches. Download them to keep a copy."
            : saved === "saving"
              ? "Saving"
              : saved && `Saved to ${saved.file}`}
        </p>
      </div>

      {needsTn && (
        <div className="panel mt-5 flex items-center justify-between gap-4 p-4">
          <div>
            <p id="tn-label" className="text-sm font-medium">
              I need TN support
            </p>
            <p id="tn-help" className="mt-1 text-sm text-muted">
              Turn this off to see matches without the TN blocker. Match percentages don&apos;t change.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={applyTn}
            aria-labelledby="tn-label"
            aria-describedby="tn-help"
            onClick={() => onApplyTn(!applyTn)}
            className={`flex h-11 w-20 shrink-0 items-center rounded-full border px-1 text-xs font-medium ${applyTn ? "justify-end border-brand bg-brand" : "justify-start border-line bg-raised"}`}
          >
            <span className="grid size-8 place-items-center rounded-full bg-white text-ink">{applyTn ? "On" : "Off"}</span>
          </button>
        </div>
      )}

      {meets === 0 && topGaps.length > 0 && (
        <div className="panel mt-5 p-4 text-sm">
          <p>No role meets every listed requirement yet. In your specialty, these come up most:</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {topGaps.map(([key, { n, field }]) => (
              <li key={key}>
                <button type="button" className="btn btn-quiet" onClick={() => onEdit(field)}>
                  {GAP_NAMES[key]} ({n} {n === 1 ? "role" : "roles"})
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <details className="mt-5 text-sm text-muted">
        <summary>How the match % works</summary>
        <p className="mt-2 max-w-2xl">
          It adds up points for specialty, focus, experience, skills, location, work type and languages, using only what each
          job asks for. A location or work type you haven&apos;t answered is left out. Any other detail we couldn&apos;t confirm earns no points. Requirements such as licences and visas are checked
          separately, so a high % can still have a blocker. It measures fit with the posting, not your chance of being hired.
        </p>
      </details>

      <ol className="mt-5 grid gap-3">
        {results.map((r, i) => (
          <JobCard key={r.jobId} result={r} rank={i + 1} onOpen={onOpen} onEdit={onEdit} />
        ))}
      </ol>
    </section>
  );
}

function JobCard({ result: r, rank, onOpen, onEdit }: { result: MatchResult; rank: number } & Pick<Props, "onOpen" | "onEdit">) {
  const [open, setOpen] = useState(false);
  const job = byId.get(r.jobId)!;
  const [status, tone] = STATUS[r.status];
  const barriers = [
    ...r.requirements.filter((q) => q.verdict === "unmet"),
    ...r.requirements.filter((q) => q.verdict === "unknown"),
  ];
  // In the wrong specialty, licences and boards are noise. Keep the visa blocker; count the rest.
  const wrongSpecialty = r.requirements.some((q) => q.key === "specialty" && q.verdict === "unmet");
  const shown = wrongSpecialty ? barriers.filter((q) => q.key === "specialty" || (q.key === "visa" && q.verdict === "unmet")) : barriers;
  const hiddenCount = barriers.length - shown.length;
  // Specialty is obvious to the reader, so lead with the next strongest reason.
  const best = wrongSpecialty
    ? undefined
    : r.criteria
        .filter((c) => c.earned > 0)
        .sort((a, b) => Number(a.key === "specialty") - Number(b.key === "specialty") || b.weight * b.earned - a.weight * a.earned)[0];

  return (
    <li className="panel p-4 sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-medium">
            <span className="text-muted">{rank}. </span>
            {job.title}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {job.organization}, {job.location.city}, {job.location.state}. {job.employmentType === "full_time" ? "Full-time" : "Locum tenens"}.
          </p>
        </div>
        <p className="shrink-0 text-right">
          <span className="block text-2xl font-semibold tabular-nums">{r.score}%</span>
          <span className="text-xs text-muted">match</span>
        </p>
      </div>

      <p className={`mt-3 text-sm font-medium ${tone}`}>{status}</p>
      <ul className="mt-1 grid gap-1.5 text-sm">
        {shown.map((q) => (
          <li key={q.key + q.reason}>
            {q.tag && (
              <span className={`mr-2 inline-block rounded border px-1.5 text-xs ${q.verdict === "unmet" ? "border-bad/60 text-bad" : "border-warn/60 text-warn"}`}>
                {q.tag}
              </span>
            )}
            {q.reason}
          </li>
        ))}
        {hiddenCount > 0 && (
          <li className="text-muted">
            {hiddenCount} more {hiddenCount === 1 ? "requirement" : "requirements"} not met or unknown. See details.
          </li>
        )}
        {best && <li className="text-muted">{best.reason}</li>}
      </ul>

      <button
        type="button"
        className="btn btn-quiet mt-3"
        aria-expanded={open}
        aria-controls={`why-${r.jobId}`}
        onClick={() => {
          if (!open) onOpen(r, rank);
          setOpen(!open);
        }}
      >
        {open ? "Hide details" : "Why this match"}
        <span className="sr-only"> for {job.title} at {job.organization}</span>
      </button>

      <div id={`why-${r.jobId}`} hidden={!open} className="mt-4 border-t border-line pt-4 text-sm">
        <h3 className="font-medium">Requirements</h3>
        <ul className="mt-2 grid gap-2">
          {r.requirements.map((q) => (
            <li key={q.key + q.reason} className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span>
                <span className={q.verdict === "met" ? "text-good" : q.verdict === "unmet" ? "text-bad" : "text-warn"}>
                  {q.verdict === "met" ? "Met: " : q.verdict === "unmet" ? "Blocker: " : "Unknown: "}
                </span>
                {q.reason}
              </span>
              {q.verdict !== "met" && (
                <button type="button" className="min-h-9 text-brand-soft underline" onClick={() => onEdit(q.field)}>
                  Edit<span className="sr-only"> {GAP_NAMES[q.key]}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
        <h3 className="mt-5 font-medium">How the {r.score}% adds up</h3>
        <ul className="mt-2 grid gap-2">
          {r.criteria.map((c) => (
            <li key={c.key} className="grid grid-cols-[1fr_auto] gap-x-4">
              <span>
                <span className="text-muted">{c.label}: </span>
                {c.reason}
              </span>
              <span className="tabular-nums">
                {c.counted ? `${Math.round(c.weight * c.earned * 10) / 10} of ${c.weight}` : "Not counted"}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-muted">
          We could check {r.coverage}% of what this job asks for.{r.note && ` ${r.note}`}
        </p>
        <h3 className="mt-5 font-medium">From the posting</h3>
        <p className="mt-1 text-muted">{job.description}</p>
      </div>
    </li>
  );
}
