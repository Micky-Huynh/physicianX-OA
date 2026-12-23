"use client";

import { useState } from "react";
import {
  ANY,
  BOARD_DISCIPLINES,
  BOARD_STATUSES,
  EMPLOYMENT_TYPES,
  LICENCE_STATUSES,
  SPECIALTIES,
  SUBSPECIALTIES,
  VISA_NEEDS,
  VISA_ROUTES,
  type Profile,
  type ProfileKey,
  type Role,
} from "@/lib/profile";
import { PLACE_NAMES, PROVINCES } from "@/lib/places";
import { STATE_NAMES, US_STATES } from "@/lib/us-states";
import { useKeptState } from "./kept-state";
import { CheckIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type AnyField = Profile[ProfileKey];
type Patch = { value?: unknown; complete?: boolean };

const LABELS: Record<string, string> = {
  [ANY]: "No preference",
  full_time: "Full-time",
  part_time: "Part-time",
  locum_tenens: "Locum tenens",
  none: "I don't need visa support",
  h1b: "H-1B",
  j1Waiver: "J-1 waiver",
  tn: "TN",
  certified: "Certified",
  eligible: "Eligible",
  neither: "Neither",
  active: "Active",
  pending: "Application pending",
  inactive: "Inactive",
  attending: "Attending",
  training: "Training",
  other: "Other",
};
const LICENCE_LABELS: Record<string, string> = { ...LABELS, eligible: "Eligible to obtain" };
const text = (v: string) => LABELS[v] ?? v;

/** Plain lines describing a field's value, for the collapsed card. */
export function summarize(name: ProfileKey, field: AnyField): string[] {
  const v = field.value;
  if (v === null) return [];
  if (typeof v === "string") return [v];
  if (!v.length) return ["None"];
  switch (name) {
    case "boards":
      return (v as NonNullable<Profile["boards"]["value"]>).map((b) => `${b.discipline}: ${text(b.status).toLowerCase()}`);
    case "licences":
      return (v as NonNullable<Profile["licences"]["value"]>).map((l) => `${l.state}: ${LICENCE_LABELS[l.status].toLowerCase()}`);
    case "experience":
      return (v as Role[]).map((r) => `${r.title}, ${r.start ?? "start unknown"} to ${r.end ?? "present"} (${text(r.kind).toLowerCase()})`);
    case "skills":
    case "languages":
    case "preferredStates":
      return (v as string[]).map(text);
    default:
      return [(v as string[]).map(text).join(", ")];
  }
}

export function FieldEditor({ name, field, onChange }: { name: ProfileKey; field: AnyField; onChange: (p: Patch) => void }) {
  const set = (value: unknown) => onChange({ value });
  const items = (Array.isArray(field.value) ? field.value : []) as never[];

  switch (name) {
    case "specialty":
      return (
        <Select label="Specialty" value={(field.value as string) ?? ""} options={SPECIALTIES} onChange={set} placeholder="Choose one" />
      );
    case "subspecialties":
      return <Checks legend="Practice focus" options={SUBSPECIALTIES} value={items} onChange={set} />;
    case "fellowships":
      return (
        <>
          <Checks legend="Completed fellowships" options={BOARD_DISCIPLINES} value={items} onChange={set} />
          <Complete label="These are all my fellowships" field={field} onChange={onChange} />
        </>
      );
    case "visaNeeds":
      return <Checks legend="Visa support you need" options={VISA_NEEDS} value={items} onChange={set} exclusive="none" />;
    case "visaEligibility":
      return <Checks legend="Visas you qualify for" options={VISA_ROUTES} value={items} onChange={set} />;
    case "tentativeStates":
      return null; // Answered one place at a time on its own card.
    case "employmentTypes":
      return (
        <Checks
          legend="Preferred work type"
          options={[...EMPLOYMENT_TYPES, ANY]}
          labels={{ [ANY]: "Open to any" }}
          value={items}
          onChange={set}
          exclusive={ANY}
        />
      );
    case "preferredStates": {
      const states = items as string[];
      const any = states.includes(ANY);
      return (
        <>
          <Check label="No preference" checked={any} onChange={(on) => set(on ? [ANY] : null)} />
          {!any && (
            <>
              <Chips items={states} names={PLACE_NAMES} onRemove={(s) => set(orNull(states.filter((x) => x !== s)))} />
              <Select
                label="Add a state or province"
                value=""
                groups={[
                  { label: "US states", options: US_STATES.filter((s) => !states.includes(s)) },
                  { label: "Canadian provinces and territories", options: PROVINCES.filter((s) => !states.includes(s)) },
                ]}
                labels={PLACE_NAMES}
                placeholder="Choose a state or province"
                onChange={(s) => set([...states, s])}
              />
            </>
          )}
        </>
      );
    }
    case "skills":
    case "languages":
      return (
        <TextList
          name={name}
          label={name === "skills" ? "Add a skill or procedure" : "Add a language"}
          items={items}
          onChange={(v) => set(orNull(v))}
        />
      );
    case "boards":
      return (
        <>
          <Rows
            items={items as { discipline: string; status: string }[]}
            blank={{ discipline: "", status: "" }}
            isComplete={(b) => !!b.discipline && !!b.status}
            name={name}
            addLabel="Add a board"
            onChange={set}
            render={(b, edit) => (
              <>
                <Select
                  label="Board"
                  value={b.discipline}
                  placeholder={b.discipline ? undefined : "Choose one"}
                  options={BOARD_DISCIPLINES}
                  onChange={(discipline) => edit({ ...b, discipline })}
                />
                <Select
                  label="Status"
                  value={b.status}
                  placeholder={b.status ? undefined : "Choose one"}
                  options={BOARD_STATUSES}
                  onChange={(status) => edit({ ...b, status })}
                />
              </>
            )}
          />
          <Complete label="This is my full US board status" field={field} onChange={onChange} />
        </>
      );
    case "licences":
      return (
        <>
          <Rows
            items={items as { state: string; status: string }[]}
            blank={{ state: "", status: "" }}
            isComplete={(l) => !!l.state && !!l.status}
            name={name}
            addLabel="Add a licence"
            onChange={set}
            render={(l, edit) => (
              <>
                <Select
                  label="State"
                  value={l.state}
                  placeholder={l.state ? undefined : "Choose one"}
                  options={US_STATES}
                  labels={STATE_NAMES}
                  onChange={(state) => edit({ ...l, state })}
                />
                <Select
                  label="Status"
                  value={l.status}
                  placeholder={l.status ? undefined : "Choose one"}
                  options={LICENCE_STATUSES}
                  labels={LICENCE_LABELS}
                  onChange={(status) => edit({ ...l, status })}
                />
              </>
            )}
          />
          <Complete label="These are all my US licences" field={field} onChange={onChange} />
        </>
      );
    case "experience":
      return (
        <Rows
          items={items as Role[]}
          blank={{ title: "", kind: "" as Role["kind"], specialty: "" as Role["specialty"], focus: null, start: null, end: null }}
          isComplete={(r) => !!r.title.trim() && !!r.kind && !!r.specialty}
          name={name}
          addLabel="Add a role"
          onChange={set}
          render={(r, edit) => (
            <>
              <label className="grid gap-1 text-sm">
                <span className="text-muted-foreground">Title</span>
                <Input value={r.title} onChange={(e) => edit({ ...r, title: e.target.value })} />
              </label>
              <Select
                label="Type"
                value={r.kind}
                placeholder={r.kind ? undefined : "Choose one"}
                options={["attending", "training", "other"]}
                onChange={(kind) => edit({ ...r, kind: kind as Role["kind"] })}
              />
              <Select
                label="Specialty"
                value={r.specialty}
                placeholder={r.specialty ? undefined : "Choose one"}
                options={SPECIALTIES}
                onChange={(s) => edit({ ...r, specialty: s as Role["specialty"] })}
              />
              <Select
                label="Focus"
                value={r.focus ?? ""}
                options={SUBSPECIALTIES}
                placeholder="None"
                onChange={(f) => edit({ ...r, focus: (f || null) as Role["focus"] })}
              />
              <DateInput label="Start" value={r.start} onChange={(start) => edit({ ...r, start })} />
              <DateInput label="End (blank if current)" value={r.end} onChange={(end) => edit({ ...r, end })} />
            </>
          )}
        />
      );
  }
}

const orNull = <T,>(a: T[]) => (a.length ? a : null);

function Select(props: {
  label: string;
  value: string;
  options?: readonly string[];
  /** Options under headings, instead of one plain list. */
  groups?: { label: string; options: readonly string[] }[];
  labels?: Record<string, string>;
  placeholder?: string;
  onChange: (v: string) => void;
}) {
  const option = (o: string) => (
    <NativeSelectOption key={o} value={o}>
      {props.labels?.[o] ?? text(o)}
    </NativeSelectOption>
  );
  return (
    <label className="grid gap-1 text-sm">
      <span className="text-muted-foreground">{props.label}</span>
      <NativeSelect value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.placeholder && <NativeSelectOption value="">{props.placeholder}</NativeSelectOption>}
        {props.options?.map(option)}
        {props.groups?.map((g) => (
          <NativeSelectOptGroup key={g.label} label={g.label}>
            {g.options.map(option)}
          </NativeSelectOptGroup>
        ))}
      </NativeSelect>
    </label>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <Checkbox checked={checked} onCheckedChange={(on) => onChange(on === true)} />
      {label}
    </label>
  );
}

/** Pills like the ones on the PhysicianX homepage. More than one can apply. */
function Checks(props: {
  legend: string;
  options: readonly string[];
  labels?: Record<string, string>;
  value: string[];
  /** Picking this clears the others, and the reverse. */
  exclusive?: string;
  onChange: (v: string[] | null) => void;
}) {
  const change = (next: string[]) => {
    const added = next.find((v) => !props.value.includes(v));
    if (added && added === props.exclusive) return props.onChange([added]);
    props.onChange(orNull(added ? next.filter((v) => v !== props.exclusive) : next));
  };
  return (
    <ToggleGroup
      type="multiple"
      variant="outline"
      spacing={2}
      aria-label={`${props.legend}, choose any that apply`}
      value={props.value}
      onValueChange={change}
    >
      {props.options.map((o) => (
        <ToggleGroupItem key={o} value={o}>
          {props.value.includes(o) && <CheckIcon aria-hidden />}
          {props.labels?.[o] ?? text(o)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Lets a missing item count as "no" instead of "unknown". */
function Complete({ label, field, onChange }: { label: string; field: AnyField; onChange: (p: Patch) => void }) {
  return (
    <div className="mt-3">
      <Check
        label={label}
        checked={field.complete}
        onChange={(complete) => onChange({ complete, value: field.value ?? (complete ? [] : null) })}
      />
      <p className="text-xs text-muted-foreground">Tick this and we&apos;ll treat anything missing as a no, not a question.</p>
    </div>
  );
}

function Chips({ items, names, onRemove }: { items: string[]; names?: Record<string, string>; onRemove: (s: string) => void }) {
  if (!items.length) return null;
  return (
    <ul className="my-2 flex flex-wrap gap-2">
      {items.map((s) => (
        <li key={s}>
          <Button variant="secondary" size="sm" className="bg-white/10 text-left hover:bg-white/20" onClick={() => onRemove(s)}>
            {s}
            <XIcon aria-hidden />
            <span className="sr-only">{names?.[s] && `, ${names[s]}`}, remove</span>
          </Button>
        </li>
      ))}
    </ul>
  );
}

function TextList({ name, label, items, onChange }: { name: ProfileKey; label: string; items: string[]; onChange: (v: string[]) => void }) {
  const [value, setValue] = useKeptState(`${name}-typed`, "");
  return (
    <>
      <Chips items={items} onRemove={(s) => onChange(items.filter((x) => x !== s))} />
      <form
        className="mt-2 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const added = value
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          if (added.length) onChange([...new Set([...items, ...added])]);
          setValue("");
        }}
      >
        <label className="grid flex-1 gap-1 text-sm">
          <span className="text-muted-foreground">{label}</span>
          <Input value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <Button type="submit" variant="outline">
          Add
        </Button>
      </form>
    </>
  );
}

/** A new row is held here until it's complete, so an unanswered default is never saved as a fact. */
function Rows<T>(props: {
  name: ProfileKey;
  items: T[];
  blank: T;
  isComplete: (item: T) => boolean;
  addLabel: string;
  onChange: (v: T[] | null) => void;
  render: (item: T, edit: (v: T) => void) => React.ReactNode;
}) {
  const { items, onChange } = props;
  // Stable ids, so removing a row never moves typed text into its neighbour.
  const [ids, setIds] = useState(() => items.map(() => crypto.randomUUID() as string));
  const [adding, setAdding] = useKeptState<T | null>(`${props.name}-adding`, null);
  return (
    <div className="grid gap-4">
      {items.map((item, i) => (
        <div key={ids[i] ?? i} className="grid items-end gap-3 border-b border-line pb-4 sm:grid-cols-2">
          {props.render(item, (v) => onChange(items.map((x, j) => (j === i ? v : x))))}
          <Button
            variant="outline"
            className="justify-self-start"
            onClick={() => {
              setIds(ids.filter((_, j) => j !== i));
              onChange(orNull(items.filter((_, j) => j !== i)));
            }}
          >
            Remove
          </Button>
        </div>
      ))}
      {adding ? (
        <div className="grid items-end gap-3 border-b border-line pb-4 sm:grid-cols-2">
          {props.render(adding, setAdding)}
          <div className="flex flex-wrap gap-3">
            <Button
              disabled={!props.isComplete(adding)}
              onClick={() => {
                setIds([...ids, crypto.randomUUID()]);
                onChange([...items, adding]);
                setAdding(null);
              }}
            >
              Save
            </Button>
            <Button variant="outline" onClick={() => setAdding(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" className="justify-self-start" onClick={() => setAdding(props.blank)}>
          {props.addLabel}
        </Button>
      )}
    </div>
  );
}

function DateInput({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  const [raw, setRaw] = useState(value ?? "");
  const valid = raw === "" || /^(19|20)\d{2}(-(0[1-9]|1[0-2]))?$/.test(raw);
  return (
    <label className="grid gap-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <Input
        placeholder="YYYY-MM"
        value={raw}
        aria-invalid={!valid}
        onChange={(e) => {
          const next = e.target.value.trim();
          setRaw(next);
          if (next === "" || /^(19|20)\d{2}(-(0[1-9]|1[0-2]))?$/.test(next)) onChange(next || null);
        }}
      />
      {!valid && <span className="text-xs text-bad">Use YYYY-MM, or just the year.</span>}
    </label>
  );
}
