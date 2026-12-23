"use client";

import { useState } from "react";
import type { FieldState, Profile, ProfileKey } from "@/lib/profile";
import { FieldEditor, summarize } from "./field-editor";

type AnyField = Profile[ProfileKey];

const FIELDS: Record<ProfileKey, { label: string; ask: string; optional?: boolean }> = {
  visaNeeds: { label: "Visa support", ask: "Do you need an employer to support a visa? Many roles don't offer it." },
  licences: { label: "State licences", ask: "We didn't find a US state licence. Add any you hold or have applied for." },
  boards: { label: "Board status", ask: "We didn't find your US board status. Are you certified or eligible?" },
  specialty: { label: "Specialty", ask: "We couldn't tell your specialty. Which one do you practise?" },
  experience: { label: "Training and experience", ask: "We didn't find any roles. Add your training and attending work." },
  preferredStates: { label: "Where you'd work", ask: "Which states would you consider?" },
  employmentTypes: { label: "Work type", ask: "What kind of work are you looking for?" },
  subspecialties: { label: "Practice focus", ask: "Add a focus if one applies.", optional: true },
  fellowships: { label: "Fellowships", ask: "Add any fellowships you completed.", optional: true },
  skills: { label: "Skills and procedures", ask: "Add the skills and procedures you use." },
  languages: { label: "Languages", ask: "Add the languages you speak with patients.", optional: true },
};
const ORDER = Object.keys(FIELDS) as ProfileKey[];

/** Missing optional details are shown, but don't demand attention. */
export const needsAttention = (key: ProfileKey, state: FieldState) =>
  state === "needs_review" || (state === "unknown" && !FIELDS[key].optional);

const BADGE: Record<FieldState, [string, string]> = {
  needs_review: ["Please check", "border-warn/60 text-warn"],
  unknown: ["Not found", "border-line text-muted"],
  extracted: ["From your CV", "border-line text-muted"],
  confirmed: ["Confirmed", "border-good/50 text-good"],
};

interface Props {
  profile: Profile;
  notice?: string;
  isUpdate: boolean;
  hasChanges: boolean;
  openField: ProfileKey | null;
  onChange: (key: ProfileKey, field: AnyField) => void;
  onConfirm: () => void;
  onDiscard: () => void;
  onStartOver: () => void;
}

export function Review(props: Props) {
  const { profile, notice, isUpdate, hasChanges, openField, onChange } = props;
  // Grouping is fixed on arrival so cards don't jump away while being edited.
  const [first] = useState(() => ORDER.filter((k) => needsAttention(k, profile[k].state)));
  const rest = ORDER.filter((k) => !first.includes(k));
  const open = ORDER.filter((k) => needsAttention(k, profile[k].state)).length;

  const card = (key: ProfileKey) => (
    <FieldCard
      key={key}
      name={key}
      field={profile[key]}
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
        {!isUpdate && (
          <button type="button" className="btn btn-quiet" onClick={props.onStartOver}>
            Use a different CV
          </button>
        )}
      </div>
    </section>
  );
}

function FieldCard(props: { name: ProfileKey; field: AnyField; startOpen: boolean; onChange: (f: AnyField) => void }) {
  const { name, field, onChange } = props;
  const [editing, setEditing] = useState(props.startOpen);
  const { label, ask } = FIELDS[name];
  const [badge, tone] = BADGE[field.state];
  const summary = summarize(name, field);

  const update = (patch: { value?: unknown; complete?: boolean }) =>
    onChange({ ...field, ...patch, origin: "user", state: "confirmed", note: undefined } as AnyField);

  return (
    <article id={`field-${name}`} tabIndex={-1} aria-labelledby={`label-${name}`} className="panel scroll-mt-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`label-${name}`} className="font-medium">
          {label}
        </h3>
        <span className={`rounded-full border px-2.5 py-0.5 text-xs ${tone}`}>{badge}</span>
      </div>
      {summary.length > 0 ? (
        <ul className="mt-2 text-sm break-words text-white/90">
          {summary.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      ) : (
        !field.note && <p className="mt-2 text-sm text-muted">{ask}</p>
      )}
      {field.note && <p className="mt-2 text-sm text-warn">{field.note}</p>}

      {editing && (
        <div className="mt-4 border-t border-line pt-4">
          <FieldEditor name={name} field={field} onChange={update} />
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {field.state === "needs_review" && field.value !== null && (
          <button type="button" className="btn btn-quiet" onClick={() => update({})}>
            Looks right
          </button>
        )}
        <button type="button" className="btn btn-quiet" aria-expanded={editing} onClick={() => setEditing(!editing)}>
          {editing ? "Done" : field.value === null ? "Add" : "Edit"}
          <span className="sr-only"> {label}</span>
        </button>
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
