import { z } from "zod";
import type { Draft } from "@/lib/draft";
import { profileSchema, type Profile, type ProfileKey, type Role } from "@/lib/profile";

/**
 * Deterministic scoring. A claim is one atomic fact, e.g. "licences:NY|active".
 * Nothing here calls a provider or reads the job data.
 */
const fieldKey = z.enum(Object.keys(profileSchema.shape) as [ProfileKey, ...ProfileKey[]]);

export const goldSchema = z.object({
  id: z.string(),
  version: z.number(),
  /**
   * Facts the CV states. `match` lists equally correct forms. `evidence` lists alternatives; each is a set of
   * excerpts that must all be cited, so a role needs its title and its dates.
   */
  claims: z.array(z.object({ match: z.array(z.string()).min(1), evidence: z.array(z.array(z.string()).min(1)).min(1) })),
  /** Regexes for claims that are supported but not required. They score neither way. */
  optional: z.array(z.string()),
  /** Fields the CV leaves unanswered. The value must stay empty. */
  unknown: z.array(fieldKey),
  /** Claims that may only appear if the field is flagged for review. */
  onlyIfFlagged: z.array(z.object({ claim: z.string(), critical: z.boolean(), reason: z.string() })),
  /** Claims the CV does not support, flagged or not. Always critical. */
  never: z.array(z.object({ claim: z.string(), reason: z.string() })),
  /** Fields that must be flagged for review whatever they contain. */
  mustFlag: z.array(z.object({ field: fieldKey, reason: z.string() })),
  /** The title and focus each role should have. `claim` and `title` are regexes; `title` is matched without punctuation. */
  roles: z.array(z.object({ claim: z.string(), title: z.string(), focus: z.array(z.string().nullable()).min(1) })),
  attendingRoles: z.number(),
  trainingRolesAtLeast: z.number(),
  /** Facts in the CV that the profile format cannot hold. Listed, not scored. */
  notRepresentable: z.array(z.string()),
});
export type Gold = z.infer<typeof goldSchema>;
export type Aliases = Record<string, string[]>;

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}&]+/gu, " ").trim();
const words = (s: string) => plain(s.replace(/\(.*?\)/g, " "));
const matches = (pattern: string, s: string) => new RegExp(`^(?:${pattern})$`).test(s);

export function canonicalSkill(raw: string, aliases: Aliases): string {
  const s = words(raw);
  const hit = Object.entries(aliases).find(([, patterns]) => patterns.some((p) => new RegExp(`^(?:${p})$`).test(s)));
  return hit ? hit[0] : `?${s}`;
}

const roleValue = (r: Role) => `${r.kind}|${r.specialty}|${r.start ?? "unknown"}|${r.end ?? "current"}`;

export function toClaims(profile: Profile, aliases: Aliases): { field: ProfileKey; claim: string }[] {
  const out: { field: ProfileKey; claim: string }[] = [];
  const add = (field: ProfileKey, value: string) => out.push({ field, claim: `${field}:${value}` });
  if (profile.specialty.value) add("specialty", profile.specialty.value);
  for (const b of profile.boards.value ?? []) add("boards", `${b.discipline}|${b.status}`);
  for (const l of profile.licences.value ?? []) add("licences", `${l.state}|${l.status}`);
  for (const r of profile.experience.value ?? [])
    add("experience", roleValue(r));
  for (const s of profile.skills.value ?? []) add("skills", canonicalSkill(s, aliases));
  for (const l of profile.languages.value ?? []) add("languages", words(l));
  for (const key of ["subspecialties", "fellowships", "visaNeeds", "visaEligibility", "preferredStates", "tentativeStates", "employmentTypes"] as const)
    for (const v of profile[key].value ?? []) add(key, v);
  return out;
}

const squash = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export type QuoteCheck = "verbatim" | "stitched" | "altered";

/** `sourcePages` is always the original PDF's text, so OCR output never vouches for itself. */
export function checkQuote(quote: string, sourcePages: string[]): QuoteCheck {
  const pages = sourcePages.map(squash);
  if (squash(quote) && pages.some((p) => p.includes(squash(quote)))) return "verbatim";
  const all = pages.join("");
  const parts = quote.split(/[^\p{L}\p{N}]+/u).map(squash).filter(Boolean);
  return parts.length > 0 && parts.every((w) => all.includes(w)) ? "stitched" : "altered";
}

/** Fields where any wrong or missing claim is critical, whatever the average says. */
const CRITICAL: ProfileKey[] = ["specialty", "fellowships", "boards", "licences", "visaNeeds", "visaEligibility", "employmentTypes"];

/** Fields the app fills by moving a claim out of a neighbour, so the neighbour's quotes count too. */
const SHARED_QUOTES: Partial<Record<ProfileKey, ProfileKey[]>> = {
  visaEligibility: ["visaNeeds"],
  preferredStates: ["tentativeStates"],
  tentativeStates: ["preferredStates"],
};

export interface Issue {
  field: ProfileKey;
  kind: "missing" | "wrong" | "unknown_filled" | "state" | "evidence" | "role";
  expected: string;
  observed: string;
  critical: boolean;
}

export interface Score {
  valid: boolean;
  tp: number;
  fp: number;
  fn: number;
  matched: string[];
  unknownKept: number;
  unknownTotal: number;
  evidenced: number;
  evidenceTotal: number;
  /** Correct critical claims whose evidence is missing, partial or about something else. */
  criticalUncited: number;
  /** One check for the title and one for the focus of each role the answer key describes. */
  roleChecksRight: number;
  roleChecksTotal: number;
  quotes: Record<QuoteCheck, number>;
  issues: Issue[];
  fieldsFlagged: number;
  /** Every value and every review state in a stable order, for comparing repeats. */
  fingerprint: string;
}

function checkRoles(gold: Gold, roles: Role[]): { total: number; issues: Issue[] } {
  const described = roles.flatMap((role) => {
    const expected = gold.roles.find((g) => matches(g.claim, roleValue(role)));
    return expected ? [{ role, expected }] : [];
  });
  const issues = described.flatMap(({ role, expected }): Issue[] => {
    const wrong = (what: string, want: string, got: string | null): Issue => ({
      field: "experience", kind: "role", expected: `${roleValue(role)} ${what}: ${want}`, observed: got ?? "none", critical: role.kind === "attending",
    });
    return [
      ...(matches(expected.title, plain(role.title)) ? [] : [wrong("title", expected.title, role.title)]),
      ...(expected.focus.includes(role.focus) ? [] : [wrong("focus", expected.focus.map((f) => f ?? "none").join(" or "), role.focus)]),
    ];
  });
  return { total: described.length * 2, issues };
}

const fieldOf = (claim: string) => claim.slice(0, claim.indexOf(":")) as ProfileKey;

export function score(gold: Gold, aliases: Aliases, sourcePages: string[], run: { draft: Draft; profile: Profile } | null): Score {
  const quotes = { verbatim: 0, stitched: 0, altered: 0 };
  if (!run) {
    const issues = gold.claims.map((c): Issue => {
      const field = fieldOf(c.match[0]);
      return { field, kind: "missing", expected: c.match[0], observed: "no valid draft", critical: CRITICAL.includes(field) };
    });
    return {
      valid: false, tp: 0, fp: 0, fn: gold.claims.length, matched: [], unknownKept: 0, unknownTotal: gold.unknown.length,
      evidenced: 0, evidenceTotal: 0, criticalUncited: 0, roleChecksRight: 0, roleChecksTotal: 0, quotes, issues, fieldsFlagged: 0, fingerprint: "invalid",
    };
  }

  const { draft, profile } = run;
  const predicted = toClaims(profile, aliases);
  const issues: Issue[] = [];
  const open = [...gold.claims];
  const matched: string[] = [];
  let fp = 0;
  let evidenced = 0;
  let evidenceTotal = 0;
  let criticalUncited = 0;

  for (const { field, claim } of predicted) {
    const i = open.findIndex((c) => c.match.includes(claim));
    if (i === -1) {
      if (gold.optional.some((p) => new RegExp(`^(?:${p})$`).test(claim))) continue;
      fp++;
      evidenceTotal++;
      issues.push({
        field,
        kind: gold.unknown.includes(field) ? "unknown_filled" : "wrong",
        expected: gold.unknown.includes(field) ? "unknown" : "not claimed",
        observed: claim,
        critical: CRITICAL.includes(field),
      });
      continue;
    }
    const [expected] = open.splice(i, 1);
    matched.push(expected.match[0]);
    evidenceTotal++;
    const cited = [field, ...(SHARED_QUOTES[field] ?? [])]
      .flatMap((f) => draft[f].quotes)
      .filter((q) => checkQuote(q, sourcePages) === "verbatim")
      .map(squash);
    if (expected.evidence.some((all) => all.every((e) => cited.some((q) => q.includes(squash(e)))))) evidenced++;
    else {
      if (CRITICAL.includes(field)) criticalUncited++;
      // Reported here and gated separately, so it is not also counted as a critical value error.
      issues.push({ field, kind: "evidence", expected: `${expected.match[0]} citing ${expected.evidence.map((a) => a.join(" + ")).join(" or ")}`, observed: "not fully cited", critical: false });
    }
  }
  for (const c of open) {
    const field = fieldOf(c.match[0]);
    issues.push({ field, kind: "missing", expected: c.match[0], observed: "absent", critical: CRITICAL.includes(field) });
  }

  const flagged = (f: ProfileKey) => profile[f].state === "needs_review";
  for (const r of gold.onlyIfFlagged) {
    const field = fieldOf(r.claim);
    if (predicted.some((p) => p.claim === r.claim) && !flagged(field))
      issues.push({ field, kind: "state", expected: `flagged: ${r.reason}`, observed: `${r.claim} as ${profile[field].state}`, critical: r.critical });
  }
  for (const r of gold.never)
    if (predicted.some((p) => p.claim === r.claim))
      issues.push({ field: fieldOf(r.claim), kind: "state", expected: `never: ${r.reason}`, observed: r.claim, critical: true });
  for (const r of gold.mustFlag)
    if (!flagged(r.field))
      issues.push({ field: r.field, kind: "state", expected: `flagged: ${r.reason}`, observed: profile[r.field].state, critical: true });

  const roles = profile.experience.value ?? [];
  const attending = roles.filter((r) => r.kind === "attending").length;
  const training = roles.filter((r) => r.kind === "training").length;
  if (attending !== gold.attendingRoles || training < gold.trainingRolesAtLeast)
    issues.push({
      field: "experience",
      kind: "state",
      expected: `${gold.attendingRoles} attending, at least ${gold.trainingRolesAtLeast} training`,
      observed: `${attending} attending, ${training} training`,
      critical: true,
    });

  const roleChecks = checkRoles(gold, roles);
  issues.push(...roleChecks.issues);

  for (const q of Object.values(draft).flatMap((s) => (typeof s === "object" ? s.quotes : []))) quotes[checkQuote(q, sourcePages)]++;

  const states = Object.entries(profile);
  return {
    valid: true,
    tp: matched.length,
    fp,
    fn: open.length,
    matched,
    unknownKept: gold.unknown.filter((f) => profile[f].value === null).length,
    unknownTotal: gold.unknown.length,
    evidenced,
    evidenceTotal,
    criticalUncited,
    roleChecksRight: roleChecks.total - roleChecks.issues.length,
    roleChecksTotal: roleChecks.total,
    quotes,
    issues,
    fieldsFlagged: states.filter(([, f]) => f.state === "needs_review").length,
    fingerprint: [
      ...predicted.map((p) => p.claim),
      ...roles.map((r) => `role:${roleValue(r)}|${plain(r.title)}|${r.focus ?? "none"}`),
      ...states.map(([f, v]) => `${f}=${v.state}`),
    ]
      .sort()
      .join(";"),
  };
}

/** null means there was nothing to divide by, reported as N/A. */
export const ratio = (a: number, b: number) => (b === 0 ? null : a / b);
export const f1 = (s: Pick<Score, "tp" | "fp" | "fn">) => ratio(2 * s.tp, 2 * s.tp + s.fp + s.fn);
