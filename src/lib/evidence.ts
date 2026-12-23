import { STATE_NAMES } from "./us-states";

/**
 * Deterministic checks on what a quote actually says. The model proposes facts;
 * these rules decide whether its evidence supports them.
 */

const normalize = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Long enough that a match inside other words can't be a coincidence. */
const MIN_UNALIGNED = 12;

export interface Located {
  /** 1-based. */
  page: number;
  /** The quote as it stands in the document, extended to the end of its sentence or line. */
  context: string;
}

/** Finds a quote in the document. Short quotes must match whole words: "LP" is not found in "help". */
export function locate(quote: string, pages: string[]): Located | null {
  const q = normalize(quote);
  if (q.length < 2) return null;
  for (const [i, page] of pages.entries()) {
    let joined = "";
    const starts = new Map<number, number>();
    const ends = new Map<number, number>();
    const at: number[] = [];
    for (const m of page.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) {
      const token = normalize(m[0]);
      if (!token) continue;
      starts.set(joined.length, m.index);
      for (let n = 0; n < token.length; n++) at.push(m.index);
      joined += token;
      ends.set(joined.length, m.index + m[0].length);
    }
    for (let from = joined.indexOf(q); from !== -1; from = joined.indexOf(q, from + 1)) {
      const to = from + q.length;
      if ((!starts.has(from) || !ends.has(to)) && q.length < MIN_UNALIGNED) continue;
      const start = starts.get(from) ?? at[from];
      let end = ends.get(to) ?? at[to - 1];
      let begin = start;
      while (begin > 0 && !/[.;?!\n]/.test(page[begin - 1])) begin--;
      while (end < page.length && !/[.;?!\n]/.test(page[end])) end++;
      return { page: i + 1, context: page.slice(begin, end + 1).trim() };
    }
  }
  return null;
}

/** Sentences and lines, keeping the punctuation that ends each one. */
export const clauses = (text: string) => text.match(/[^.;?!\n]+[.;?!]*/g)?.map((c) => c.trim()).filter(Boolean) ?? [];

const HEDGE = /\b(maybe|perhaps|possibly|potentially|tentative(ly)?|might|undecided|unsure|not sure|(would|will|may|could) consider)\b/i;

const NAMES_LONGEST_FIRST = Object.entries(STATE_NAMES).sort((a, b) => b[1].length - a[1].length);

/** Codes count only in capitals, so "or" is never Oregon. */
export function statesIn(text: string): string[] {
  const found = new Set<string>();
  let rest = text;
  for (const [code, name] of NAMES_LONGEST_FIRST) {
    const re = new RegExp(`\\b${name}\\b`, "gi");
    if (re.test(rest)) {
      found.add(code);
      rest = rest.replace(re, " ");
    }
  }
  for (const m of rest.matchAll(/\b[A-Z]{2}\b/g)) if (m[0] in STATE_NAMES) found.add(m[0]);
  return [...found];
}

const NEGATION = /\b(not(?! (only|sure))|no longer|never|except|excluding|other than|avoid\w*|ruled out|(do|does|would|wo|ca)n['’]?t)\b/i;
const POSITIVE = /\b(open to|interested in|prefer\w*|seek\w*|looking|consider\w*|fine|ok|yes)\b/i;
/** "Not willing to leave Ohio" is a wish to stay there. */
const STAYING = /\b(leave|leaving|outside|from|beyond)\b/i;

/**
 * Splits the states in a preference into firm, tentative and excluded.
 * "Not interested in California" excludes it, up to the next positive wording.
 * "NJ/PA or Florida?" makes only Florida tentative: a question mark or a trailing
 * "maybe" applies to the last place named, a leading "maybe" to all that follow.
 */
export function preferenceStates(contexts: string[]): { firm: Set<string>; tentative: Set<string>; excluded: Set<string> } {
  const firm = new Set<string>();
  const tentative = new Set<string>();
  const excluded = new Set<string>();
  for (const clause of contexts.flatMap(clauses)) {
    const segments = clause
      .replace(/\b(any\w*) but\b/gi, "$1 except")
      .split(/,|\/|&|\bor\b|\band\b|\bbut\b/)
      .filter((s) => /[\p{L}?]/u.test(s));
    const lastNamed = segments.findLastIndex((s) => statesIn(s).length > 0);
    let hedgedFromHere = false;
    let negatedFromHere = false;
    segments.forEach((segment, i) => {
      const states = statesIn(segment);
      const negation = segment.search(NEGATION);
      if (negation !== -1) {
        negatedFromHere = true;
        const unclear = STAYING.test(segment) ? states : statesIn(segment.slice(0, negation));
        for (const s of states) (unclear.includes(s) ? tentative : excluded).add(s);
        return;
      }
      if (POSITIVE.test(segment)) negatedFromHere = false;
      if (negatedFromHere) {
        for (const s of states) excluded.add(s);
        return;
      }
      const hedge = segment.search(HEDGE);
      const before = hedge !== -1 && (!states.length || statesIn(segment.slice(0, hedge)).length === 0);
      if (before) hedgedFromHere = true;
      const trailing = i === lastNamed && (clause.includes("?") || segments.slice(i + 1).some((s) => HEDGE.test(s)));
      for (const s of states) (hedgedFromHere || hedge !== -1 || trailing ? tentative : firm).add(s);
    });
  }
  // One doubtful mention is enough to ask.
  for (const s of tentative) firm.delete(s);
  for (const s of excluded) { firm.delete(s); tentative.delete(s); }
  return { firm, tentative, excluded };
}

export type VisaRoute = "h1b" | "j1Waiver" | "tn";
const VISA_NAME: Record<VisaRoute, RegExp> = { h1b: /\bH-?1B\b/i, j1Waiver: /\bJ-?1\b/i, tn: /\bTN\b/ };
const NEEDS_SUPPORT = /\b(need\w*|requir\w*|sponsor\w*|support\w*|waiver|petition\w*)\b/i;
const NO_SUPPORT = /\b(no|not|without|never|don't|doesn't)\b[^.;\n]{0,40}\b(sponsor\w*|visa|support)\b/i;
const ELIGIBLE = /\b(eligib\w*|status|authori[sz]\w*|qualif\w*|citizen\w*)\b/i;

/** Saying you qualify for a visa is not saying you need an employer to support it. */
export function visaStatement(route: VisaRoute, contexts: string[]): "need" | "eligible" | "unclear" {
  const about = contexts.flatMap(clauses).filter((c) => VISA_NAME[route].test(c));
  if (about.some((c) => NEEDS_SUPPORT.test(c) && !NO_SUPPORT.test(c))) return "need";
  return about.some((c) => ELIGIBLE.test(c)) ? "eligible" : "unclear";
}
export const saysNoSupportNeeded = (contexts: string[]) => contexts.some((c) => NO_SUPPORT.test(c));

const WANTS = /\b(seek\w*|looking for|open to|interested in|prefer\w*|availab\w*|consider\w*|desir\w*|want\w*)\b/i;
const WORK_TYPE = { full_time: /\bfull[- ]?time\b/i, part_time: /\bpart[- ]?time\b/i, locum_tenens: /\blocums?\b/i };
const JOB_DATES = /\b(19|20)\d{2}\b|['’]\d{2}\b|\bpresent\b/i;

/** A current or past job says what someone does, not what they want next. */
export function workTypeStatement(
  type: keyof typeof WORK_TYPE,
  contexts: string[],
  roleTitles: string[],
): "wanted" | "tentative" | "job_history" | "unclear" {
  const about = contexts.flatMap(clauses).filter((c) => WORK_TYPE[type].test(c));
  const wanted = about.filter((c) => WANTS.test(c));
  if (wanted.length) return wanted.some((c) => HEDGE.test(c) || c.includes("?")) ? "tentative" : "wanted";
  const titles = roleTitles.map(normalize).filter(Boolean);
  const isJob = (c: string) => JOB_DATES.test(c) || titles.some((t) => normalize(c).includes(t) || t.includes(normalize(c)));
  return about.length && about.every(isJob) ? "job_history" : "unclear";
}

const LICENCE_WORDS = /\b(lic|licen[cs]\w*|active|appl\w*|eligib\w*|pending|inactive|expired|suspend\w*|revok\w*|surrender\w*)\b/i;
const NOT_YET_ACTIVE = /\b(appl(y|ied|ying|ication)|pending|inactive|expired|lapsed|eligib\w*)\b/i;
const LICENCE_LOST = /\b(suspend\w*|revok\w*|surrender\w*|lapsed|expired|inactive)\b/i;
const NEVER_LOST = /\b(never|not)( been)? (suspended|revoked|surrendered|lapsed|expired)\b/gi;
const NOT_ACTIVE = /\b(no|not|non|never|isn['’]?t|no longer)[ -]((currently|yet|an?) )*(active|reinstated|licen[cs]ed)\b/i;
const FORMER = /\b(former(ly)?|previous(ly)?|no longer)\b/i;
const LICENCE_STATUS = new RegExp([/\bactive\b/, /\breinstated\b/, NOT_YET_ACTIVE, LICENCE_LOST, FORMER].map((r) => r.source).join("|"), "i");

/** "OH suspended, MI active" says two things. A state with no status of its own shares its neighbour's. */
function licenceStatements(clause: string): string[] {
  const byState = clause.split(/,|\band\b|\bbut\b|\//).reduce<string[]>(
    (out, part) => (out.length && !statesIn(part).length ? [...out.slice(0, -1), `${out.at(-1)}, ${part}`] : [...out, part]),
    [],
  );
  return byState.reduce<string[]>((out, part) => {
    const previous = out.at(-1);
    const shares = previous !== undefined && (!LICENCE_STATUS.test(previous) || !LICENCE_STATUS.test(part));
    return shares ? [...out.slice(0, -1), `${previous}, ${part}`] : [...out, part];
  }, []);
}

function saysActive(statement: string): boolean {
  const s = statement.replace(NEVER_LOST, " ");
  if (NOT_ACTIVE.test(s)) return false;
  const active = /\bactive\b/i.test(s);
  if (LICENCE_LOST.test(s)) return active && /\breinstated\b/i.test(s);
  return !FORMER.test(s) && (active || !NOT_YET_ACTIVE.test(s));
}

/** The evidence must name the state, be about a licence, and not contradict an active status. */
export function supportsLicence({ state, status }: { state: string; status: string }, contexts: string[]): boolean {
  if (!contexts.some((c) => statesIn(c).includes(state) && LICENCE_WORDS.test(c))) return false;
  const about = contexts.flatMap(clauses).flatMap(licenceStatements).filter((s) => statesIn(s).includes(state));
  return about.length > 0 && (status !== "active" || about.some(saysActive));
}

const BOARD_WORDS = /\b(AB[A-Z]{2}|board\w*|diplomate|certif\w*|BE|BC)\b/i;
const BOARD_NAME: Record<string, RegExp> = {
  "Internal Medicine": /\bABIM\b|internal medicine/i,
  "Cardiovascular Disease": /cardiovascular|cardiolog/i,
  "Interventional Cardiology": /interventional/i,
  "Critical Care Medicine": /critical care/i,
  "Emergency Medicine": /\bABEM\b|emergency medicine/i,
};
const NOT_YET_CERTIFIED = /\b(await\w*|eligib\w*|pending|scheduled|BE)\b/i;
const NOT_CERTIFIED = /\b(not|never|no)\b[^.;\n]{0,20}\bcertified\b/i;
const CERTIFICATION_LOST = /\b(expired|lapsed|failed|revoked|suspended|surrendered|former(ly)?|not (current|renewed|maintained|passed))\b/i;

export function supportsBoard({ discipline, status }: { discipline: string; status: string }, contexts: string[]): boolean {
  const about = contexts.filter((c) => BOARD_WORDS.test(c) && (BOARD_NAME[discipline]?.test(c) ?? true));
  if (!about.length) return false;
  if (status === "certified") return about.some((c) => !NOT_CERTIFIED.test(c) && !CERTIFICATION_LOST.test(c) && (/\b(certified|diplomate|passed)\b/i.test(c) || !NOT_YET_CERTIFIED.test(c)));
  return true;
}

/** A sentence about a fellowship has to name the field. "Other" is any fellowship we don't list. */
export const supportsFellowship = (discipline: string, contexts: string[]): boolean =>
  contexts.flatMap(clauses).some((c) => /\bfellow(s|ship|ships)?\b/i.test(c) && (BOARD_NAME[discipline]?.test(c) ?? true));
