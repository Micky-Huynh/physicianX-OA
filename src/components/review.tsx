"use client";

import { useState } from "react";
import { usable, type FieldState, type Profile, type ProfileKey } from "@/lib/profile";
import { STATE_NAMES } from "@/lib/us-states";
import { FieldEditor, summarize } from "./field-editor";

type AnyField = Profile[ProfileKey];

const FIELDS: Record<ProfileKey, { label: string; ask: string; optional?: boolean }> = {
  visaNeeds: { label: "Visa support", ask: "Do you need an employer to support a visa? Many roles don't offer it." },
  visaEligibility: { label: "Visa eligibility", ask: "Add any visa you already qualify for.", optional: true },
  licences: { label: "State licences", ask: "We didn't find a US state licence. Add any you hold or have applied for." },
  boards: { label: "Board status", ask: "We didn't find your US board status. Are you certified or eligible?" },
  specialty: { label: "Specialty", ask: "We couldn't tell your specialty. Which one do you practise?" },
  experience: { label: "Training and experience", ask: "We didn't find any roles. Add your training and attending work." },
  preferredStates: { label: "Where you'd work", ask: "Which states would you consider?" },
  tentativeStates: { label: "Places you said maybe to", ask: "", optional: true },
  employmentTypes: { label: "Preferred work type", ask: "Which opportunities are you looking for?" },
  subspecialties: { label: "Practice focus", ask: "Add a focus if one applies.", optional: true },
  fellowships: { label: "Fellowships", ask: "Add any fellowships you completed.", optional: true },
  skills: { label: "Skills and procedures", ask: "Add the skills and procedures you use." },
  languages: { label: "Languages", ask: "Add the languages you speak with patients.", optional: true },
};
const ORDER = Object.keys(FIELDS) as ProfileKey[];

const CREDENTIALS: ProfileKey[] = ["licences", "boards"];

/** Missing optional details are shown, but don't demand attention. */
export const needsAttention = (key: ProfileKey, state: FieldState) =>
  state === "needs_review" || (state === "unknown" && !FIELDS[key].optional);

const BADGE: Record<FieldState, [string, string]> = {
  extracted: ["Extracted", "bg-good/15 text-good"],
  needs_review: ["Needs confirmation", "bg-warn/15 text-warn"],
  unknown: ["Not specified", "bg-raised text-white"],
  confirmed: ["Confirmed", "border border-good/50 text-good"],
};
const LEGEND: [FieldState, string][] = [
  ["extracted", "Stated in your CV"],
  ["needs_review", "Ambiguous or possibly out of date"],
  ["unknown", "Not in your CV"],
];

function Tag({ state }: { state: FieldState }) {
  const [label, tone] = BADGE[state];
  return <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs ${tone}`}>{label}</span>;
}

interface Props {
  profile: Profile;
  notice?: string;
  isUpdate: boolean;
  hasChanges: boolean;
  openField: ProfileKey | null;
  onChange: (key: ProfileKey, field: AnyField) => void;
  onConfirm: () => void;
  onDiscard: () => void;
}

export function Review(props: Props) {
  const { profile, notice, isUpdate, hasChanges, openField, onChange } = props;
  // Grouping is fixed on arrival so cards don't jump away while being edited.
  const [first] = useState(() => ORDER.filter((k) => needsAttention(k, profile[k].state)));
  const rest = ORDER.filter((k) => !first.includes(k));
  const open = ORDER.filter((k) => needsAttention(k, profile[k].state)).length;

  const card = (key: ProfileKey) => key === "tentativeStates" ? <MaybeCard key={key} profile={profile} onChange={onChange} /> : (
    <FieldCard
      key={key}
      name={key}
      field={profile[key]}
      context={key === "employmentTypes" ? currentRole(profile) : key === "visaNeeds" ? eligibilityNote(profile) : undefined}
      startOpen={key === openField || (first.includes(key) && profile[key].state === "unknown")}
      onChange={(f) => onChange(key, f)}
    />
  );

  return (
    <section className="py-6">
      <h1 tabIndex={-1} className="text-3xl font-semibold tracking-tight">
        Check your profile
      </h1>
      <p role="status" className="mt-2 text-muted">
        {open
          ? `${open} ${open === 1 ? "item needs" : "items need"} your input. You can skip any, and we'll treat them as unknown.`
          : "Nothing is waiting on you. Look it over, then see your matches."}
      </p>
      <ul aria-label="What the tags mean" className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
        {LEGEND.map(([state, meaning]) => (
          <li key={state} className="flex items-center gap-2">
            <Tag state={state} />
            {meaning}
          </li>
        ))}
      </ul>
      {notice && <p className="mt-4 rounded-lg border border-warn/60 p-3 text-sm">{notice}</p>}

      {first.length > 0 && (
        <>
          <h2 className="mt-8 mb-3 text-lg font-medium">Needs your input</h2>
          <div className="grid gap-3">{first.map(card)}</div>
        </>
      )}
      {rest.length > 0 && (
        <>
          <h2 className="mt-8 mb-3 text-lg font-medium">The rest of your profile</h2>
          <div className="grid gap-3">{rest.map(card)}</div>
        </>
      )}

      <div className="sticky bottom-0 -mx-4 mt-8 flex flex-wrap items-center gap-3 border-t border-line bg-ink px-4 py-4">
        <button type="button" className="btn btn-primary" onClick={props.onConfirm}>
          {isUpdate ? "Update my matches" : "See my matches"}
        </button>
        {isUpdate && (
          <button type="button" className="btn btn-quiet" onClick={props.onDiscard}>
            {hasChanges ? "Discard changes" : "Back to matches"}
          </button>
        )}
      </div>
    </section>
  );
}

/** Shown beside the work type question as context, never used as the answer. */
function currentRole(profile: Profile): string | undefined {
  const titles = (usable(profile.experience) ?? []).filter((r) => r.kind !== "other" && r.end === null).map((r) => r.title);
  return titles.length ? `Current role: ${titles.join(", ")}` : undefined;
}

/** Being eligible doesn't answer whether an employer has to support the visa, so we ask. */
function eligibilityNote(profile: Profile): string | undefined {
  const routes = profile.visaEligibility.value;
  if (profile.visaNeeds.state === "confirmed" || !routes?.length) return undefined;
  return `You're eligible for: ${summarize("visaEligibility", profile.visaEligibility).join(", ")}. That doesn't tell us if you need an employer to support it.`;
}

/** Each tentative place needs its own yes or no before it can count as a preference. */
function MaybeCard({ profile, onChange }: { profile: Profile; onChange: Props["onChange"] }) {
  const { tentativeStates: field, preferredStates: preferred } = profile;
  if (field.value === null && field.origin === "cv") return null;
  const answer = (state: string, include: boolean) => {
    const left = field.value!.filter((s) => s !== state);
    onChange("tentativeStates", { ...field, origin: "user", value: left.length ? left : null, ...(left.length ? {} : { state: "unknown", note: undefined }) });
    if (include)
      onChange("preferredStates", {
        ...preferred,
        value: [...new Set([...(preferred.value ?? []), state])],
        origin: "user",
        // Adding one place doesn't settle doubts about the others.
        state: preferred.state === "needs_review" ? "needs_review" : "confirmed",
      });
  };
  return (
    <article id="field-tentativeStates" tabIndex={-1} aria-labelledby="label-tentativeStates" className="panel scroll-mt-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="label-tentativeStates" className="font-medium">
          {FIELDS.tentativeStates.label}
        </h3>
        {field.value && <Tag state={field.state} />}
      </div>
      {field.note && <p className="mt-2 text-sm text-warn">{field.note}</p>}
      {!field.value && (
        <p role="status" className="mt-2 text-sm text-muted">
          All answered. You can change your places under {FIELDS.preferredStates.label}.
        </p>
      )}
      <ul className="mt-3 grid gap-3">
        {field.value?.map((s) => (
          <li key={s} className="flex flex-wrap items-center gap-3 text-sm">
            <span className="min-w-28">{STATE_NAMES[s]}</span>
            <button type="button" className="btn btn-quiet" onClick={() => answer(s, true)}>
              Include<span className="sr-only"> {STATE_NAMES[s]}</span>
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => answer(s, false)}>
              Leave out<span className="sr-only"> {STATE_NAMES[s]}</span>
            </button>
          </li>
        ))}
      </ul>
    </article>
  );
}

function FieldCard(props: {
  name: ProfileKey;
  field: AnyField;
  context?: string;
  startOpen: boolean;
  onChange: (f: AnyField) => void;
}) {
  const { name, field, context, onChange } = props;
  // A short fixed list is quicker to answer in place than behind an Edit button.
  const inline = name === "employmentTypes";
  const [editing, setEditing] = useState(props.startOpen);
  const { label, ask } = FIELDS[name];
  const summary = summarize(name, field);

  const update = (patch: { value?: unknown; complete?: boolean }, approved = false) => {
    // Editing one credential must not quietly approve another that is still in doubt.
    const holdReview = CREDENTIALS.includes(name) && field.state === "needs_review" && !approved && patch.value !== null;
    if (holdReview) return onChange({ ...field, ...patch, origin: "user" } as AnyField);
    const next = { ...field, ...patch, origin: "user", note: undefined };
    // Clearing an answer leaves it unspecified, not confirmed.
    onChange({ ...next, state: next.value === null ? "unknown" : "confirmed" } as AnyField);
  };

  return (
    <article id={`field-${name}`} tabIndex={-1} aria-labelledby={`label-${name}`} className="panel scroll-mt-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`label-${name}`} className="font-medium">
          {label}
        </h3>
        <Tag state={field.state} />
      </div>
      {context && <p className="mt-2 text-sm break-words text-muted">{context}</p>}
      {inline ? null : summary.length > 0 ? (
        <ul className="mt-2 text-sm break-words text-white/90">
          {summary.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      ) : (
        !field.note && <p className="mt-2 text-sm text-muted">{ask}</p>
      )}
      {field.note && <p className="mt-2 text-sm text-warn">{field.note}</p>}

      {inline && (
        <div className="mt-2">
          <FieldEditor name={name} field={field} onChange={update} />
          <p className="mt-1 text-sm text-muted">{ask}</p>
        </div>
      )}
      {!inline && editing && (
        <div className="mt-4 border-t border-line pt-4">
          <FieldEditor name={name} field={field} onChange={update} />
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {field.state === "needs_review" && field.value !== null && (
          <button type="button" className="btn btn-quiet" onClick={() => update({}, true)}>
            Looks right
          </button>
        )}
        {!inline && (
          <button type="button" className="btn btn-quiet" aria-expanded={editing} onClick={() => setEditing(!editing)}>
            {editing ? "Done" : field.value === null ? "Add" : "Edit"}
            <span className="sr-only"> {label}</span>
          </button>
        )}
      </div>
      {field.evidence.length > 0 && (
        <details className="mt-3 text-sm text-muted">
          <summary>Where this came from</summary>
          <ul className="mt-2 grid gap-2">
            {field.evidence.map((e, i) => (
              <li key={i} className="border-l-2 border-line pl-3 break-words">
                &ldquo;{e.quote}&rdquo;{e.page && <span> Page {e.page}</span>}
              </li>
            ))}
          </ul>
          {field.origin === "user" && <p className="mt-2">You&apos;ve reviewed or changed this since.</p>}
        </details>
      )}
    </article>
  );
}
