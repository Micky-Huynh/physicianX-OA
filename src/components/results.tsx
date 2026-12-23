"use client";

import { useMemo, useState } from "react";
import { jobs } from "@/lib/jobs";
import { matchAll, type MatchResult, type MatchStatus, type Requirement } from "@/lib/matching";
import type { Profile, ProfileKey } from "@/lib/profile";
import { Button } from "@/components/ui/button";
import { Card, COVER_CARD, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { RevealOnScroll } from "./reveal-on-scroll";
import type { CvEntry } from "./upload";

const GROUPS: { status: MatchStatus; stat: string; title: string; tone: string }[] = [
  { status: "listed_requirements_met", stat: "meet every requirement", title: "Meets every listed requirement", tone: "text-good" },
  { status: "needs_confirmation", stat: "need a detail from you", title: "Needs a detail from you", tone: "text-warn" },
  { status: "gap", stat: "have a blocker", title: "Has a blocker", tone: "text-bad" },
];
const VERDICT = { met: ["Met", "text-good"], unmet: ["Blocker", "text-bad"], unknown: ["Unknown", "text-warn"] } as const;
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
  const ranked = results.map((result, i) => ({ result, rank: i + 1 }));
  const inGroup = (s: MatchStatus) => ranked.filter(({ result }) => result.status === s);
  // The TN switch moves cards between groups. Ones already seen shouldn't build again.
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const needsTn = profile.visaNeeds.value?.includes("tn");

  // Gaps in the physician's own specialty are the ones worth acting on.
  const gaps = new Map<Requirement["key"], { n: number; field: ProfileKey }>();
  for (const r of results) {
    if (r.requirements.find((q) => q.key === "specialty")?.verdict !== "met") continue;
    for (const q of r.requirements) if (q.verdict !== "met") gaps.set(q.key, { n: (gaps.get(q.key)?.n ?? 0) + 1, field: q.field });
  }
  const topGaps = [...gaps].sort((a, b) => b[1].n - a[1].n).slice(0, 3);

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 tabIndex={-1} className="display text-4xl sm:text-5xl">
          Your matches
        </h1>
        <Button variant="outline" onClick={() => onEdit()}>
          Edit profile
        </Button>
      </div>

      <div className="mt-6 grid gap-3 lg:grid-cols-2">
        <TopMatch result={results[0]} onOpen={() => onOpen(results[0], 1)} onEdit={onEdit} />
        <div className="frame flex flex-col justify-center px-5 py-3 sm:px-7">
          <p role="status" className="sr-only">
            {GROUPS.map((g) => `${inGroup(g.status).length} ${g.stat}`).join(", ")}
          </p>
          <ul className="divide-y divide-line">
            {GROUPS.map((g) => {
              const n = inGroup(g.status).length;
              const body = (
                <>
                  <span className={`w-16 text-5xl font-extralight tabular-nums ${n ? g.tone : "text-muted-foreground"}`}>{n}</span>
                  <span className={n ? "" : "text-muted-foreground"}>{g.stat}</span>
                </>
              );
              return (
                <li key={g.status}>
                  {n ? (
                    <a href={`#group-${g.status}`} className="flex items-center gap-3 py-3 underline-offset-4 hover:underline">
                      {body}
                    </a>
                  ) : (
                    <span className="flex items-center gap-3 py-3">{body}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {saved === "failed" && (
        <p role="alert" className="mt-4 text-sm text-bad">
          We couldn&apos;t save these matches. Download them below to keep a copy.
        </p>
      )}

      {needsTn && (
        <Card className="mt-3 flex-row items-center justify-between p-4 sm:px-7">
          <div>
            <p id="tn-label" className="text-sm font-medium">
              I need TN support
            </p>
            <p id="tn-help" className="mt-1 text-sm text-muted-foreground">
              Turn off to ignore TN blockers. Match % stays the same.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3 text-sm font-medium">
            <span aria-hidden>{applyTn ? "On" : "Off"}</span>
            <Switch checked={applyTn} onCheckedChange={onApplyTn} aria-labelledby="tn-label" aria-describedby="tn-help" />
          </div>
        </Card>
      )}

      {inGroup("listed_requirements_met").length === 0 && topGaps.length > 0 && (
        <Card className="mt-3 flex-row flex-wrap items-center justify-between gap-3 p-4 text-sm sm:px-7">
          <p>Most often missing in your specialty:</p>
          <ul className="flex flex-wrap gap-2">
            {topGaps.map(([key, { n, field }]) => (
              <li key={key}>
                <Button variant="outline" onClick={() => onEdit(field)}>
                  {GAP_NAMES[key]} ({n} {n === 1 ? "role" : "roles"})
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {GROUPS.map((g) => {
        const group = inGroup(g.status);
        return (
          group.length > 0 && (
            <section key={g.status} id={`group-${g.status}`} aria-labelledby={`title-${g.status}`} className="scroll-mt-4 pt-10">
              <h2 id={`title-${g.status}`} className="text-2xl font-light">
                {g.title}
              </h2>
              <ol className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(3,minmax(0,1fr))]">
                {group.map(({ result, rank }) => (
                  <li key={result.jobId} className="grid">
                    <RevealOnScroll
                      skip={revealed.has(result.jobId)}
                      onReveal={() => setRevealed((ids) => new Set([...ids, result.jobId]))}
                    >
                      <JobCard result={result} rank={rank} onOpen={() => onOpen(result, rank)} onEdit={onEdit} />
                    </RevealOnScroll>
                  </li>
                ))}
              </ol>
            </section>
          )
        );
      })}

      <div className="mt-12 grid gap-6 border-t border-line pt-6 text-sm text-muted-foreground lg:grid-cols-2">
        <details>
          <summary className="w-fit py-2 text-white">How the match % works</summary>
          <p className="mt-1 max-w-xl">
            It adds up points for specialty, focus, experience, skills, location, work type and languages, using only what each job asks
            for. A location or work type you haven&apos;t answered is left out. Any other detail we couldn&apos;t confirm earns no points.
            Requirements such as licences and visas are checked separately, so a high % can still have a blocker. It measures fit with the
            posting, not your chance of being hired.
          </p>
        </details>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 lg:justify-end">
          <p role="status" className="min-w-0 break-all">
            {saved === "saving" ? "Saving" : saved && saved !== "failed" && `Saved to ${saved.file}`}
          </p>
          <Button variant="outline" onClick={onDownload}>
            Download JSON
          </Button>
        </div>
      </div>
    </section>
  );
}

/** What a card says at a glance: the strongest reason, the main barrier, and the names of any others. */
function glance(r: MatchResult) {
  const barriers = [...r.requirements.filter((q) => q.verdict === "unmet"), ...r.requirements.filter((q) => q.verdict === "unknown")];
  // In the wrong specialty, licences and boards are noise. Name the visa blocker; count the rest.
  const wrongSpecialty = r.requirements.some((q) => q.key === "specialty" && q.verdict === "unmet");
  const [main, ...others] = barriers;
  const named = wrongSpecialty ? others.filter((q) => q.key === "visa" && q.verdict === "unmet") : others;
  // Specialty is obvious to the reader, so lead with the next strongest reason.
  const best = wrongSpecialty
    ? undefined
    : r.criteria
        .filter((c) => c.earned > 0)
        .sort((a, b) => Number(a.key === "specialty") - Number(b.key === "specialty") || b.weight * b.earned - a.weight * a.earned)[0];
  return { best, main, named, uncounted: others.length - named.length };
}

const place = (id: string) => {
  const job = byId.get(id)!;
  return `${job.location.city}, ${job.location.state} · ${job.employmentType === "full_time" ? "Full-time" : "Locum tenens"}`;
};

interface CardProps extends Pick<Props, "onEdit"> {
  result: MatchResult;
  onOpen: () => void;
}

function TopMatch({ result: r, onOpen, onEdit }: CardProps) {
  const job = byId.get(r.jobId)!;
  const { best, main } = glance(r);
  return (
    <Card className="justify-between gap-8 rounded-3xl border-transparent bg-brand bg-none p-5 sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium">Top of your list</p>
          <p className="mt-2 text-2xl font-light sm:text-3xl">{job.title}</p>
          <p className="mt-2 text-sm">
            {job.organization}
            <span className="block">{place(r.jobId)}</span>
          </p>
        </div>
        <p className="shrink-0 text-right">
          <span className="block text-5xl font-extralight tabular-nums sm:text-6xl">{r.score}%</span>
          <span className="text-sm">match</span>
        </p>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <ul className="grid max-w-sm gap-1 text-sm">
          {best && <li>{best.reason}</li>}
          {main && (
            <li>
              <strong>{main.verdict === "unmet" ? "Blocker" : "To confirm"}:</strong> {main.reason}
            </li>
          )}
        </ul>
        <Details result={r} onOpen={onOpen} onEdit={onEdit}>
          <Button variant="light" className={COVER_CARD}>
            See why
          </Button>
        </Details>
      </div>
    </Card>
  );
}

function JobCard({ result: r, rank, onOpen, onEdit }: CardProps & { rank: number }) {
  const job = byId.get(r.jobId)!;
  const { best, main, named, uncounted } = glance(r);
  const also = [
    ...named.map((q) => q.tag ?? GAP_NAMES[q.key]),
    ...(uncounted ? [`${uncounted} other ${uncounted === 1 ? "requirement" : "requirements"}`] : []),
  ];
  return (
    // Stays clickable while it builds. Only the inner part starts grey, as on the first screen.
    <Card data-keep-motion className="pointer-events-auto min-w-0">
      <div data-pixel-content data-keep-motion className="flex flex-1 flex-col gap-4">
        <CardHeader>
          <CardTitle>
            <h3>
              <span className="text-muted-foreground">{rank}. </span>
              {job.title}
            </h3>
          </CardTitle>
          <CardDescription>
            {job.organization}
            <span className="block">{place(r.jobId)}</span>
          </CardDescription>
          <CardAction className="text-3xl font-extralight tabular-nums">
            {r.score}%<span className="sr-only"> match</span>
          </CardAction>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          <Progress value={r.score} aria-hidden />
          <ul className="grid gap-2">
            {best && <li>{best.reason}</li>}
            {main && (
              <li className={VERDICT[main.verdict][1]}>
                {main.reason}
                {also.length > 0 && <span className="mt-1 block text-muted-foreground">Also: {also.join(", ")}</span>}
              </li>
            )}
          </ul>
        </CardContent>
        <CardFooter className="mt-auto -mb-2">
          <Details result={r} onOpen={onOpen} onEdit={onEdit}>
            <Button variant="link" className={cn("px-0", COVER_CARD)}>
              Why this match
              <span className="sr-only">
                : {job.title} at {job.organization}
              </span>
            </Button>
          </Details>
        </CardFooter>
      </div>
    </Card>
  );
}

/** The side panel for one job. `children` is the button that opens it, and focus returns there on close. */
function Details({ result: r, onOpen, onEdit, children }: CardProps & { children: React.ReactNode }) {
  const job = byId.get(r.jobId)!;
  const order = { unmet: 0, unknown: 1, met: 2 };
  return (
    <Sheet onOpenChange={(isOpen) => isOpen && onOpen()}>
      <SheetTrigger asChild>{children}</SheetTrigger>
      <SheetContent showCloseButton={false} className="block w-full overflow-y-auto p-5 text-sm sm:max-w-xl sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <SheetTitle>{job.title}</SheetTitle>
            <SheetDescription className="mt-2">
              {job.organization}
              <span className="block">{place(r.jobId)}</span>
            </SheetDescription>
          </div>
          <SheetClose asChild>
            <Button variant="outline">Close</Button>
          </SheetClose>
        </div>

        <h3 className="mt-8 text-lg font-light">What the job requires</h3>
        <ul className="mt-2 divide-y divide-line">
          {[...r.requirements]
            .sort((a, b) => order[a.verdict] - order[b.verdict])
            .map((q) => (
              <li key={q.key + q.reason} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 py-2">
                <span className={`font-medium ${VERDICT[q.verdict][1]}`}>{VERDICT[q.verdict][0]}</span>
                <span>{q.reason}</span>
                {q.verdict !== "met" && (
                  <Button variant="link" className="px-0" onClick={() => onEdit(q.field)}>
                    Edit<span className="sr-only"> {GAP_NAMES[q.key]}</span>
                  </Button>
                )}
              </li>
            ))}
        </ul>

        <h3 className="mt-8 text-lg font-light">How the {r.score}% adds up</h3>
        <ul className="mt-3 grid gap-4">
          {r.criteria.map((c) => (
            <li key={c.key}>
              <p className="flex justify-between gap-4 font-medium">
                {c.label}
                <span className="shrink-0 tabular-nums">
                  {c.counted ? `${Math.round(c.weight * c.earned * 10) / 10} of ${c.weight}` : "Not counted"}
                </span>
              </p>
              {c.counted && <Progress value={c.earned * 100} className="my-1.5" aria-hidden />}
              <p className="text-muted-foreground">{c.reason}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-muted-foreground">
          We could check {r.coverage}% of what this job asks for.{r.note && ` ${r.note}`}
        </p>

        <h3 className="mt-8 text-lg font-light">From the posting</h3>
        <p className="mt-2 text-muted-foreground">{job.description}</p>
      </SheetContent>
    </Sheet>
  );
}
