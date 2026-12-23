import { policies, type Job } from "./jobs";
import { ANY, usable, type Profile, type ProfileKey, type Role } from "./profile";

export const POLICY_VERSION = "2";

export type Verdict = "met" | "unmet" | "unknown";
export type MatchStatus = "listed_requirements_met" | "needs_confirmation" | "gap";

export interface Requirement {
  key: "specialty" | "board" | "licence" | "visa" | "fellowship" | "experience";
  field: ProfileKey;
  verdict: Verdict;
  reason: string;
  /** Short label for a badge, e.g. "TN". */
  tag?: string;
}

export interface Criterion {
  key: string;
  field: ProfileKey;
  label: string;
  weight: number;
  /** Fraction of the weight supported by evidence. */
  earned: number;
  /** Fraction of the weight we could judge either way. */
  assessed: number;
  /** False while an optional preference is unanswered. It then has no effect on the score, only on coverage. */
  counted: boolean;
  reason: string;
}

export interface MatchResult {
  jobId: string;
  status: MatchStatus;
  score: number;
  coverage: number;
  requirements: Requirement[];
  criteria: Criterion[];
  note?: string;
}

export interface MatchOptions {
  /** The TN tag. Off means "do not count my TN need against jobs". */
  applyTn: boolean;
  /** YYYY-MM, passed in so results are reproducible. */
  asOf: string;
}

// ---------- experience ----------

const toMonth = (d: string, fallbackMonth: number) => {
  const [y, m] = d.split("-").map(Number);
  return y * 12 + (m ?? fallbackMonth) - 1;
};

function mergedMonths(intervals: [number, number][]): number {
  let total = 0;
  let reach = -Infinity;
  for (const [start, end] of [...intervals].sort((a, b) => a[0] - b[0])) {
    if (end <= reach) continue;
    total += end - Math.max(start, reach);
    reach = end;
  }
  return total;
}

/** Year-only dates give a range, so a threshold inside it stays unknown. */
export function attendingYears(roles: Role[], matches: (r: Role) => boolean, asOf: string) {
  const relevant = roles.filter((r) => r.kind === "attending" && matches(r));
  const undated = relevant.some((r) => !r.start);
  const now = toMonth(asOf, 12);
  const span = (startMonth: number, endMonth: number) =>
    mergedMonths(
      relevant
        .filter((r) => r.start)
        .map((r): [number, number] => [
          toMonth(r.start!, startMonth),
          Math.min(now, r.end ? toMonth(r.end, endMonth) : now),
        ])
        .filter(([s, e]) => e > s),
    ) / 12;
  return { min: span(12, 1), max: undated ? Infinity : span(1, 12) };
}

// ---------- skills ----------

const ALIASES: [RegExp, string][] = [
  [/^(tte|transthoracic echo(cardiography|cardiogram)?)$/, "transthoracic echo"],
  [/^(tee|transesophageal echo(cardiography|cardiogram)?)$/, "transesophageal echo"],
  [/^stress echo(cardiography)?$/, "stress echo"],
  [/^(exercise )?stress test(ing|s)?$/, "stress testing"],
  [/^echo(cardiography)?$/, "echocardiography"],
  [/^((direct[- ]current|dc) )?cardioversion$/, "cardioversion"],
  [/^(pci|percutaneous coronary intervention)$/, "pci"],
  [/^(diagnostic )?(cardiac )?catheterization$/, "diagnostic catheterization"],
  [/^(iabp|intra-aortic balloon pump)$/, "intra-aortic balloon pump"],
  [/^(cvcs?|central lines?|central venous (catheter(ization)?|line)s?( placement| insertion)?)$/, "central venous catheter"],
  [/^(a-lines?|art\.? lines?|arterial lines?)$/, "arterial line"],
  [/^(thora|thoracentesis)$/, "thoracentesis"],
  [/^(para|paracentesis)$/, "paracentesis"],
  [/^(lp|lumbar punctures?)$/, "lumbar puncture"],
  [/^(vent(ilator)?) (mgmt|management)$/, "ventilator management"],
  [/^(endotracheal )?intubation$/, "intubation"],
  [/^airway( management)?$/, "airway management"],
  [/^(us|pocus|ultrasound|(bedside|point[- ]of[- ]care) ultrasound)$/, "bedside ultrasound"],
  [/^fast( exam)?$/, "fast exam"],
  [/^(qi|quality improvement)$/, "quality improvement"],
  [/^(critical care|icu)( medicine)?$/, "critical care"],
];

/** Having the specific skill is evidence for the broader one, never the reverse. */
const IMPLIES: Record<string, string[]> = {
  "transthoracic echo": ["echocardiography"],
  "transesophageal echo": ["echocardiography"],
  "stress echo": ["echocardiography"],
  "fast exam": ["bedside ultrasound"],
};

export function concept(label: string): string {
  const s = label.toLowerCase().replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim();
  return ALIASES.find(([re]) => re.test(s))?.[1] ?? s;
}

// ---------- helpers ----------

const list = new Intl.ListFormat("en", { type: "conjunction" });
const years = (n: number) => `${Math.floor(n * 10) / 10} ${n === 1 ? "year" : "years"}`;
const VISA_LABEL = { h1b: "H-1B", j1Waiver: "J-1 waiver", tn: "TN" } as const;
type Visa = keyof typeof VISA_LABEL;

function listCriterion(
  base: Pick<Criterion, "key" | "field" | "label" | "weight">,
  wanted: string[],
  held: string[] | null,
  complete: boolean,
): Criterion {
  const have = new Set(held ?? []);
  const found = wanted.filter((w) => have.has(w));
  const missing = wanted.filter((w) => !have.has(w));
  const parts = [];
  if (found.length) parts.push(`You have ${list.format(found)}.`);
  if (missing.length) parts.push(`${complete ? "Not in your profile" : "Couldn't confirm"}: ${list.format(missing)}.`);
  return {
    ...base,
    earned: found.length / wanted.length,
    assessed: held && complete ? 1 : found.length / wanted.length,
    counted: true,
    reason: parts.join(" "),
  };
}

// ---------- one job ----------

export function matchJob(profile: Profile, job: Job, opts: MatchOptions): MatchResult {
  const policy = policies[job.id];
  if (!policy) throw new Error(`No reviewed policy for ${job.id}`);
  const requirements: Requirement[] = [];
  const criteria: Criterion[] = [];

  // Specialty
  const specialty = usable(profile.specialty);
  const specialtyVerdict: Verdict = !specialty ? "unknown" : specialty === job.specialty ? "met" : "unmet";
  const specialtyReason = !specialty
    ? "Your specialty isn't confirmed yet."
    : specialty === job.specialty
      ? `Your specialty is ${job.specialty}.`
      : `This role is in ${job.specialty}; your profile says ${specialty}.`;
  requirements.push({ key: "specialty", field: "specialty", verdict: specialtyVerdict, reason: specialtyReason });
  criteria.push({
    key: "specialty",
    field: "specialty",
    label: "Specialty",
    weight: 35,
    earned: specialtyVerdict === "met" ? 1 : 0,
    assessed: specialty ? 1 : 0,
    counted: true,
    reason: specialtyReason,
  });

  if (job.subspecialty) {
    const focus = usable(profile.subspecialties);
    const hit = !!focus?.includes(job.subspecialty);
    const known = hit || (!!focus && profile.subspecialties.complete);
    criteria.push({
      key: "subspecialty",
      field: "subspecialties",
      label: "Practice focus",
      weight: 15,
      earned: hit ? 1 : 0,
      assessed: known ? 1 : 0,
      counted: true,
      reason: hit
        ? `Your practice focus is ${job.subspecialty}.`
        : known
          ? `This role focuses on ${job.subspecialty}, which isn't in your profile.`
          : `Couldn't confirm a focus in ${job.subspecialty}.`,
    });
  }

  // Board
  const boards = usable(profile.boards);
  const held = (boards ?? []).filter((b) => b.discipline === policy.board).map((b) => b.status);
  const needsCertified = policy.boardIsPreference || job.boardRequirement === "certified";
  let board: Verdict;
  let boardReason: string;
  if (held.includes("certified")) {
    board = "met";
    boardReason = `Board certified in ${policy.board}.`;
  } else if (held.includes("eligible")) {
    board = needsCertified ? "unmet" : "met";
    boardReason = needsCertified
      ? `Board eligible in ${policy.board}, but this role ${policy.boardIsPreference ? "prefers" : "requires"} certification.`
      : `Board eligible in ${policy.board}, which this role accepts.`;
  } else if (held.includes("neither") || (boards && profile.boards.complete)) {
    board = "unmet";
    boardReason = `No ${policy.board} board certification${needsCertified ? "" : " or eligibility"} in your profile.`;
  } else {
    board = "unknown";
    boardReason = `Couldn't confirm your ${policy.board} board status.`;
  }
  if (policy.boardIsPreference) {
    criteria.push({
      key: "board",
      field: "boards",
      label: "Preferred certification",
      weight: 5,
      earned: board === "met" ? 1 : 0,
      assessed: board === "unknown" ? 0 : 1,
      counted: true,
      reason: boardReason,
    });
  } else {
    requirements.push({ key: "board", field: "boards", verdict: board, reason: boardReason });
  }

  // Licence
  const licences = usable(profile.licences);
  for (const state of job.requiredLicenses) {
    const statuses = (licences ?? []).filter((l) => l.state === state).map((l) => l.status);
    const flexible = policy.acceptsLicenceEligibility;
    let verdict: Verdict;
    let reason: string;
    if (statuses.includes("active")) {
      verdict = "met";
      reason = `Active ${state} licence.`;
    } else if (flexible && statuses.includes("eligible")) {
      verdict = "met";
      reason = `Eligible for a ${state} licence, which this role accepts.`;
    } else if (flexible && !(licences && profile.licences.complete && !statuses.length)) {
      verdict = "unknown";
      reason = statuses.length
        ? `Your ${state} licence is ${statuses[0]}. Confirm that you're eligible to obtain one.`
        : `Couldn't confirm a ${state} licence or eligibility for one.`;
    } else if (statuses.length) {
      verdict = "unmet";
      reason = `Needs an active ${state} licence; yours is ${statuses[0]}.`;
    } else if (licences && profile.licences.complete) {
      verdict = "unmet";
      reason = `No ${state} licence in your profile.`;
    } else {
      verdict = "unknown";
      reason = `Couldn't confirm an active ${state} licence.`;
    }
    requirements.push({ key: "licence", field: "licences", verdict, reason, tag: `${state} licence` });
  }

  // Visa. Several needs mean any one of those routes would work.
  const stated = usable(profile.visaNeeds);
  if (!stated || !stated.length) {
    const offersAll = Object.values(job.visaSponsorship).every(Boolean);
    const tnOnly = !offersAll && !!usable(profile.visaEligibility)?.includes("tn");
    requirements.push({
      key: "visa",
      field: "visaNeeds",
      verdict: offersAll ? "met" : "unknown",
      reason: offersAll
        ? "Offers H-1B, J-1 waiver and TN support."
        : tnOnly
          ? `You're eligible for TN status. Confirm if you need an employer to support it; this job ${job.visaSponsorship.tn ? "does" : "doesn't"}.`
          : "Tell us whether you need visa support.",
      tag: offersAll ? undefined : tnOnly ? "TN" : "Visa",
    });
  } else {
    const needs = stated.filter((v): v is Visa => v !== "none" && (v !== "tn" || opts.applyTn));
    const offered = needs.filter((v) => job.visaSponsorship[v]);
    const names = (vs: Visa[]) => new Intl.ListFormat("en", { type: "disjunction" }).format(vs.map((v) => VISA_LABEL[v]));
    if (!needs.length) {
      requirements.push({
        key: "visa",
        field: "visaNeeds",
        verdict: "met",
        reason: stated.includes("tn") ? "TN need is switched off." : "You don't need visa support.",
      });
    } else {
      const ok = offered.length > 0;
      requirements.push({
        key: "visa",
        field: "visaNeeds",
        verdict: ok ? "met" : "unmet",
        reason: ok ? `Offers ${names(offered)} support.` : `You need ${names(needs)} support, which this job doesn't offer.`,
        tag: names(ok ? offered : needs),
      });
    }
  }

  // Fellowship
  if (policy.fellowship) {
    const f = usable(profile.fellowships);
    const has = f?.includes(policy.fellowship);
    requirements.push({
      key: "fellowship",
      field: "fellowships",
      verdict: has ? "met" : f && profile.fellowships.complete ? "unmet" : "unknown",
      reason: has
        ? `Completed a ${policy.fellowship} fellowship.`
        : f && profile.fellowships.complete
          ? `Requires a ${policy.fellowship} fellowship.`
          : `Couldn't confirm a ${policy.fellowship} fellowship.`,
    });
  }

  // Experience
  const need = job.minYearsExperience;
  if (need > 0) {
    const roles = usable(profile.experience);
    const area = policy.experienceFocus ?? job.specialty;
    let verdict: Verdict = "unknown";
    let earned = 0;
    let reason = `Couldn't confirm your attending years in ${area}.`;
    if (roles && (roles.length || profile.experience.complete)) {
      const { min, max } = attendingYears(
        roles,
        (r) => (policy.experienceFocus ? r.focus === policy.experienceFocus : r.specialty === job.specialty),
        opts.asOf,
      );
      verdict = min >= need ? "met" : max < need ? "unmet" : "unknown";
      earned = Math.min(min / need, 1);
      reason =
        verdict === "unknown"
          ? `Your dates don't show clearly whether you have ${years(need)} in ${area}.`
          : `${years(min)} as an attending in ${area}; this role ${policy.yearsArePreference ? "prefers" : "asks for"} ${need}.`;
    }
    if (!policy.yearsArePreference) {
      requirements.push({ key: "experience", field: "experience", verdict, reason });
    }
    criteria.push({
      key: "experience",
      field: "experience",
      label: "Relevant experience",
      weight: 15,
      earned,
      assessed: verdict === "unknown" ? earned : 1,
      counted: true,
      reason,
    });
  }

  // Skills and procedures share one list, so a skill named twice counts once.
  const wantedSkills = [...new Set([...job.preferredSkills, ...job.preferredProcedures].map(concept))];
  if (wantedSkills.length) {
    const skills = usable(profile.skills);
    const heldSkills = skills?.map(concept).flatMap((c) => [c, ...(IMPLIES[c] ?? [])]) ?? null;
    criteria.push(
      listCriterion(
        { key: "skills", field: "skills", label: "Skills and procedures", weight: 15 },
        wantedSkills,
        heldSkills,
        profile.skills.complete,
      ),
    );
  }

  // Preferences: stating any preference is a complete answer. Until then they are left out of the score.
  const states = usable(profile.preferredStates);
  if (!states?.includes(ANY)) {
    const hit = !!states?.includes(job.location.state);
    const maybe = !hit && !!profile.tentativeStates.value?.includes(job.location.state);
    const known = !!states?.length && !maybe;
    criteria.push({
      key: "state",
      field: "preferredStates",
      label: "Location",
      weight: 10,
      earned: hit ? 1 : 0,
      assessed: known ? 1 : 0,
      counted: known,
      reason: maybe
        ? `Your CV mentions ${job.location.state} as a maybe. Confirm if you'd work there.`
        : !known
          ? "Add the states you'd consider."
          : hit
            ? `${job.location.state} is one of your preferred states.`
            : `${job.location.state} isn't one of your preferred states.`,
    });
  }
  const types = usable(profile.employmentTypes);
  if (!types?.includes(ANY)) {
    const label = job.employmentType.replace("_", " ");
    const known = !!types?.length;
    const hit = !!types?.includes(job.employmentType);
    criteria.push({
      key: "employment",
      field: "employmentTypes",
      label: "Work type",
      weight: 5,
      earned: hit ? 1 : 0,
      assessed: known ? 1 : 0,
      counted: known,
      reason: !known
        ? "Add the work types you want."
        : hit
          ? `You're open to ${label} work.`
          : `This is ${label} work, which you didn't select.`,
    });
  }

  if (job.preferredLanguages.length) {
    const langs = usable(profile.languages);
    const wanted = job.preferredLanguages;
    const match = langs && wanted.filter((w) => langs.some((l) => l.trim().toLowerCase() === w.toLowerCase()));
    criteria.push(
      listCriterion(
        { key: "languages", field: "languages", label: "Languages", weight: 5 },
        wanted,
        match,
        profile.languages.complete,
      ),
    );
  }

  const total = (of: Criterion[], share: (c: Criterion) => number) => of.reduce((s, c) => s + c.weight * share(c), 0);
  const counted = criteria.filter((c) => c.counted);
  return {
    jobId: job.id,
    status: requirements.some((r) => r.verdict === "unmet")
      ? "gap"
      : requirements.some((r) => r.verdict === "unknown")
        ? "needs_confirmation"
        : "listed_requirements_met",
    score: Math.round((100 * total(counted, (c) => c.earned)) / total(counted, () => 1)),
    // Over every criterion, so a score built on few answers still shows as thin.
    coverage: Math.round((100 * total(criteria, (c) => c.assessed)) / total(criteria, () => 1)),
    requirements,
    criteria,
    note: policy.note,
  };
}

const ORDER: MatchStatus[] = ["listed_requirements_met", "needs_confirmation", "gap"];

export function matchAll(profile: Profile, jobs: Job[], opts: MatchOptions): MatchResult[] {
  return jobs
    .map((j) => matchJob(profile, j, opts))
    .sort(
      (a, b) =>
        ORDER.indexOf(a.status) - ORDER.indexOf(b.status) ||
        b.score - a.score ||
        b.coverage - a.coverage ||
        a.jobId.localeCompare(b.jobId),
    );
}
