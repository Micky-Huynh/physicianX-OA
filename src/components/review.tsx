"use client";

import { useState } from "react";
import { usable, type FieldState, type Profile, type ProfileKey } from "@/lib/profile";
import { jobs } from "@/lib/jobs";
import { hasOnlyProvincesWithoutJobs } from "@/lib/places";
import { STATE_NAMES } from "@/lib/us-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { FieldEditor, summarize } from "./field-editor";
import { KeptStateProvider, useKeptState } from "./kept-state";

type AnyField = Profile[ProfileKey];

const FIELDS: Record<ProfileKey, { label: string; ask: string; optional?: boolean }> = {
  visaNeeds: { label: "Visa support", ask: "Do you need an employer to support a visa? Many roles don't offer it." },
  visaEligibility: { label: "Visa eligibility", ask: "Add any visa you already qualify for.", optional: true },
  licences: { label: "State licences", ask: "We didn't find a US state licence. Add any you hold or have applied for." },
  boards: { label: "Board status", ask: "We didn't find your US board status. Are you certified or eligible?" },
  specialty: { label: "Specialty", ask: "We couldn't tell your specialty. Which one do you practise?" },
  experience: { label: "Training and experience", ask: "We didn't find any roles. Add your training and attending work." },
  preferredStates: { label: "Where you'd work", ask: "Which states or provinces would you consider?" },
  tentativeStates: { label: "Places you said maybe to", ask: "", optional: true },
  employmentTypes: { label: "Preferred work type", ask: "Which opportunities are you looking for?" },
  subspecialties: { label: "Practice focus", ask: "Add a focus if one applies.", optional: true },
  fellowships: { label: "Fellowships", ask: "Add any fellowships you completed.", optional: true },
  skills: { label: "Skills and procedures", ask: "Add the skills and procedures you use." },
  languages: { label: "Languages", ask: "Add the languages you speak with patients.", optional: true },
};
const ORDER = Object.keys(FIELDS) as ProfileKey[];

const GROUPS: { id: string; label: string; keys: ProfileKey[] }[] = [
  { id: "credentials", label: "Credentials", keys: ["specialty", "boards", "licences", "fellowships"] },
  { id: "practice", label: "Practice", keys: ["experience", "subspecialties", "skills", "languages"] },
  {
    id: "preferences",
    label: "Preferences",
    keys: ["visaNeeds", "visaEligibility", "preferredStates", "tentativeStates", "employmentTypes"],
  },
];
const CREDENTIALS: ProfileKey[] = ["licences", "boards"];

/** Missing optional details are shown, but don't demand attention. */
export const needsAttention = (key: ProfileKey, state: FieldState) =>
  state === "needs_review" || (state === "unknown" && !FIELDS[key].optional);

const BADGE: Record<FieldState, [string, "good" | "warn" | "secondary" | "confirmed"]> = {
  extracted: ["Extracted", "good"],
  needs_review: ["Needs confirmation", "warn"],
  unknown: ["Not specified", "secondary"],
  confirmed: ["Confirmed", "confirmed"],
};
const LEGEND: [FieldState, string][] = [
  ["extracted", "Stated in your CV"],
  ["needs_review", "Ambiguous or possibly out of date"],
  ["unknown", "Not in your CV"],
];

function Tag({ state }: { state: FieldState }) {
  const [label, variant] = BADGE[state];
  return <Badge variant={variant}>{label}</Badge>;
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
  // Fixed on arrival so cards don't jump away while being edited.
  const [first] = useState(() => ORDER.filter((k) => needsAttention(k, profile[k].state)));
  const waiting = (keys: ProfileKey[]) => keys.filter((k) => needsAttention(k, profile[k].state)).length;
  const open = waiting(ORDER);
  const sections = [...(first.length ? [{ id: "input", label: "Needs your input", keys: first }] : []), ...GROUPS];
  const [active, setActive] = useState(() => (sections.find((s) => openField && s.keys.includes(openField)) ?? sections[0]).id);
  const section = sections.find((s) => s.id === active)!;

  return (
    <section>
      <h1 tabIndex={-1} className="display text-4xl sm:text-5xl">
        Check your profile
      </h1>
      <p role="status" className="mt-3 text-muted-foreground">
        {open
          ? `${open} ${open === 1 ? "detail needs" : "details need"} your input. Skip any you like, and we'll treat them as unknown.`
          : "Nothing is waiting on you. Look it over, then see your matches."}
      </p>
      {notice && <p className="mt-4 rounded-2xl border border-warn/60 p-4 text-sm">{notice}</p>}

      <div className="frame mt-6 p-3 sm:p-5">
        <Tabs value={active} onValueChange={setActive} className="gap-4">
          <TabsList aria-label="Profile sections">
            {sections.map((s) => {
              const count = waiting(s.keys);
              return (
                <TabsTrigger key={s.id} value={s.id}>
                  {s.label}
                  {count > 0 && (
                    <Badge variant="count">
                      {count}
                      <span className="sr-only"> to answer</span>
                    </Badge>
                  )}
                </TabsTrigger>
              );
            })}
          </TabsList>
          <KeptStateProvider>
            <TabsContent value={active} className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
              {section.keys.map((key) =>
                key === "tentativeStates" ? (
                  <MaybeCard key={`${active}-${key}`} profile={profile} onChange={onChange} />
                ) : (
                  <FieldCard
                    key={`${active}-${key}`}
                    name={key}
                    field={profile[key]}
                    context={key === "employmentTypes" ? currentRole(profile) : key === "visaNeeds" ? eligibilityNote(profile) : undefined}
                    startOpen={key === openField}
                    onChange={(f) => onChange(key, f)}
                  />
                ),
              )}
            </TabsContent>
          </KeptStateProvider>
        </Tabs>
        <ul aria-label="What the tags mean" className="mt-5 flex flex-wrap gap-x-6 gap-y-2 px-1 text-xs text-muted-foreground">
          {LEGEND.map(([state, meaning]) => (
            <li key={state} className="flex items-center gap-2">
              <Tag state={state} />
              {meaning}
            </li>
          ))}
        </ul>
      </div>

      <div className="sticky bottom-0 z-10 mt-6 mx-[calc(50%-50vw)] flex flex-wrap items-center justify-between gap-3 border-t border-line bg-ink px-[calc(50vw-50%)] py-3">
        <p className="hidden text-sm font-medium sm:block">
          {open ? `${open} still unanswered. That's fine, you can come back.` : "Your profile is ready to match."}
        </p>
        <div className="flex flex-wrap gap-3">
          {isUpdate && (
            <Button variant="outline" onClick={props.onDiscard}>
              {hasChanges ? "Discard changes" : "Back to matches"}
            </Button>
          )}
          <Button onClick={props.onConfirm}>{isUpdate ? "Update my matches" : "See my matches"}</Button>
        </div>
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
    onChange("tentativeStates", {
      ...field,
      origin: "user",
      value: left.length ? left : null,
      ...(left.length ? {} : { state: "unknown", note: undefined }),
    });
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
    <Card
      role="article"
      id="field-tentativeStates"
      tabIndex={-1}
      aria-labelledby="label-tentativeStates"
      className="scroll-mt-4 gap-0 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="label-tentativeStates" className="font-medium">
          {FIELDS.tentativeStates.label}
        </h3>
        {field.value && <Tag state={field.state} />}
      </div>
      {field.note && <p className="mt-2 text-sm text-warn">{field.note}</p>}
      {!field.value && (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          All answered. You can change your places under {FIELDS.preferredStates.label}.
        </p>
      )}
      <ul className="mt-3 grid gap-3">
        {field.value?.map((s) => (
          <li key={s} className="flex flex-wrap items-center gap-3 text-sm">
            <span className="min-w-14">{STATE_NAMES[s]}</span>
            <Button variant="outline" onClick={() => answer(s, true)}>
              Include<span className="sr-only"> {STATE_NAMES[s]}</span>
            </Button>
            <Button variant="outline" onClick={() => answer(s, false)}>
              Leave out<span className="sr-only"> {STATE_NAMES[s]}</span>
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function FieldCard(props: { name: ProfileKey; field: AnyField; context?: string; startOpen: boolean; onChange: (f: AnyField) => void }) {
  const { name, field, context, onChange } = props;
  // Short fixed lists are quicker to answer in place than behind an Edit button.
  const inline = name === "employmentTypes" || name === "visaNeeds";
  const asChips = name === "skills" || name === "languages" || name === "preferredStates";
  const [editing, setEditing] = useKeptState(`${name}-editing`, props.startOpen);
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
    <Card
      role="article"
      id={`field-${name}`}
      tabIndex={-1}
      aria-labelledby={`label-${name}`}
      className={cn("scroll-mt-4 gap-0 p-4 sm:p-5", editing && "lg:col-span-2")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`label-${name}`} className="font-medium">
          {label}
        </h3>
        <Tag state={field.state} />
      </div>
      {context && <p className="mt-2 text-sm break-words text-muted-foreground">{context}</p>}
      {inline ? null : summary.length > 0 && !(asChips && editing) ? (
        <ul className={`mt-3 text-sm break-words text-white/90 ${asChips ? "flex flex-wrap gap-1.5" : "grid gap-1"}`}>
          {summary.map((s, i) => (
            <li key={i}>{asChips ? <Badge variant="chip">{s}</Badge> : s}</li>
          ))}
        </ul>
      ) : (
        !field.note && !editing && <p className="mt-2 text-sm text-muted-foreground">{ask}</p>
      )}
      {field.note && <p className="mt-3 text-sm text-warn">{field.note}</p>}
      {name === "preferredStates" && hasOnlyProvincesWithoutJobs((field.value as string[] | null) ?? []) && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          These {jobs.length} sample jobs are all in the US.
        </p>
      )}

      {inline && (
        <div className="mt-2">
          <p className="mb-3 text-sm text-muted-foreground">{ask}</p>
          <FieldEditor name={name} field={field} onChange={update} />
        </div>
      )}
      {!inline && editing && (
        <div className="mt-4 border-t border-line pt-4">
          <FieldEditor name={name} field={field} onChange={update} />
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3 empty:hidden">
        {field.state === "needs_review" && field.value !== null && <Button onClick={() => update({}, true)}>Looks right</Button>}
        {!inline && (
          <Button variant="outline" aria-expanded={editing} onClick={() => setEditing(!editing)}>
            {editing ? "Done" : field.value === null ? "Add" : "Edit"}
            <span className="sr-only"> {label}</span>
          </Button>
        )}
      </div>
      {field.evidence.length > 0 && (
        <details className="mt-3 text-sm text-muted-foreground">
          <summary className="w-fit py-1">Where this came from</summary>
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
    </Card>
  );
}
