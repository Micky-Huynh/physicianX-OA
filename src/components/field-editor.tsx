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
import { STATE_NAMES, US_STATES } from "@/lib/us-states";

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
    default:
      return [(v as string[]).map(text).join(", ")];
  }
}

export function FieldEditor({ name, field, onChange }: { name: ProfileKey; field: AnyField; onChange: (p: Patch) => void }) {
  const set = (value: unknown) => onChange({ value });
  const items = (Array.isArray(field.value) ? field.value : []) as never[];

  switch (name) {
    case "specialty":
      return <Select label="Specialty" value={(field.value as string) ?? ""} options={SPECIALTIES} onChange={set} placeholder="Choose one" />;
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
      return <WorkTypes value={items} onChange={set} />;
    case "preferredStates": {
      const states = items as string[];
      const any = states.includes(ANY);
      return (
        <>
          <Check label="No preference" checked={any} onChange={(on) => set(on ? [ANY] : null)} />
          {!any && (
            <>
              <Chips items={states} onRemove={(s) => set(orNull(states.filter((x) => x !== s)))} />
              <Select
                label="Add a state"
                value=""
                options={US_STATES.filter((s) => !states.includes(s))}
                placeholder="Choose a state"
                onChange={(s) => set([...states, s])}
              />
            </>
          )}
        </>
      );
    }
    case "skills":
    case "languages":
      return <TextList label={name === "skills" ? "Add a skill or procedure" : "Add a language"} items={items} onChange={(v) => set(orNull(v))} />;
    case "boards":
      return (
        <>
          <Rows
            items={items as { discipline: string; status: string }[]}
            blank={{ discipline: "", status: "" }}
            isComplete={(b) => !!b.discipline && !!b.status}
            addLabel="Add a board"
            confirmLabel="Confirm board"
            onChange={set}
            render={(b, edit) => (
              <>
                <Select label="Board" value={b.discipline} options={BOARD_DISCIPLINES} placeholder={b.discipline ? undefined : "Choose a board"} onChange={(discipline) => edit({ ...b, discipline })} />
                <Select label="Status" value={b.status} options={BOARD_STATUSES} placeholder={b.status ? undefined : "Choose a status"} onChange={(status) => edit({ ...b, status })} />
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
            addLabel="Add a licence"
            confirmLabel="Confirm licence"
            onChange={set}
            render={(l, edit) => (
              <>
                <Select label="State" value={l.state} options={US_STATES} labels={STATE_NAMES} placeholder={l.state ? undefined : "Choose a state"} onChange={(state) => edit({ ...l, state })} />
                <Select label="Status" value={l.status} options={LICENCE_STATUSES} labels={LICENCE_LABELS} placeholder={l.status ? undefined : "Choose a status"} onChange={(status) => edit({ ...l, status })} />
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
          addLabel="Add a role"
          confirmLabel="Confirm role"
          onChange={set}
          render={(r, edit) => (
            <>
              <label className="grid gap-1 text-sm">
                <span className="text-muted">Title</span>
                <input className="input" value={r.title} onChange={(e) => edit({ ...r, title: e.target.value })} />
              </label>
              <Select label="Type" value={r.kind} options={["attending", "training", "other"]} placeholder={r.kind ? undefined : "Choose a type"} onChange={(kind) => edit({ ...r, kind: kind as Role["kind"] })} />
              <Select label="Specialty" value={r.specialty} options={SPECIALTIES} placeholder={r.specialty ? undefined : "Choose a specialty"} onChange={(s) => edit({ ...r, specialty: s as Role["specialty"] })} />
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
  options: readonly string[];
  labels?: Record<string, string>;
  placeholder?: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="text-muted">{props.label}</span>
      <select className="input" value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.placeholder && <option value="">{props.placeholder}</option>}
        {props.options.map((o) => (
          <option key={o} value={o}>
            {props.labels?.[o] ?? text(o)}
          </option>
        ))}
      </select>
    </label>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <input type="checkbox" className="size-5 shrink-0 accent-brand" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function Checks(props: {
  legend: string;
  options: readonly string[];
  value: string[];
  exclusive?: string;
  onChange: (v: string[] | null) => void;
}) {
  const toggle = (o: string, on: boolean) => {
    if (!on) return props.onChange(orNull(props.value.filter((v) => v !== o)));
    if (o === props.exclusive) return props.onChange([o]);
    props.onChange([...props.value.filter((v) => v !== props.exclusive), o]);
  };
  return (
    <fieldset>
      <legend className="text-sm text-muted">{props.legend}</legend>
      <div className="mt-1 grid gap-x-6 sm:grid-cols-2">
        {props.options.map((o) => (
          <Check key={o} label={text(o)} checked={props.value.includes(o)} onChange={(on) => toggle(o, on)} />
        ))}
      </div>
    </fieldset>
  );
}

/** Round like the design, but still checkboxes: a CV can ask for more than one type. */
function WorkTypes({ value, onChange }: { value: string[]; onChange: (v: string[] | null) => void }) {
  const toggle = (o: string, on: boolean) => {
    if (!on) return onChange(orNull(value.filter((v) => v !== o)));
    onChange(o === ANY ? [ANY] : [...value.filter((v) => v !== ANY), o]);
  };
  return (
    <fieldset>
      <legend className="sr-only">Preferred work type, choose any that apply</legend>
      {[...EMPLOYMENT_TYPES, ANY].map((o) => (
        <label key={o} className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-5 shrink-0 appearance-none rounded-full border border-muted checked:border-[6px] checked:border-brand-soft forced-colors:appearance-auto"
            checked={value.includes(o)}
            onChange={(e) => toggle(o, e.target.checked)}
          />
          {o === ANY ? "Open to any" : text(o)}
        </label>
      ))}
    </fieldset>
  );
}

/** Lets a missing item count as "no" instead of "unknown". */
function Complete({ label, field, onChange }: { label: string; field: AnyField; onChange: (p: Patch) => void }) {
  return (
    <div className="mt-3">
      <Check label={label} checked={field.complete} onChange={(complete) => onChange({ complete, value: field.value ?? (complete ? [] : null) })} />
      <p className="text-xs text-muted">Tick this and we&apos;ll treat anything missing as a no, not a question.</p>
    </div>
  );
}

function Chips({ items, onRemove }: { items: string[]; onRemove: (s: string) => void }) {
  if (!items.length) return null;
  return (
    <ul className="my-2 flex flex-wrap gap-2">
      {items.map((s) => (
        <li key={s}>
          <button type="button" className="flex min-h-9 items-center gap-2 rounded-full bg-raised px-3 text-left text-sm" onClick={() => onRemove(s)}>
            {s}
            <span aria-hidden>×</span>
            <span className="sr-only">, remove</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function TextList({ label, items, onChange }: { label: string; items: string[]; onChange: (v: string[]) => void }) {
  const [value, setValue] = useState("");
  return (
    <>
      <Chips items={items} onRemove={(s) => onChange(items.filter((x) => x !== s))} />
      <form
        className="mt-2 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const added = value.split(",").map((s) => s.trim()).filter(Boolean);
          if (added.length) onChange([...new Set([...items, ...added])]);
          setValue("");
        }}
      >
        <label className="grid flex-1 gap-1 text-sm">
          <span className="text-muted">{label}</span>
          <input className="input" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <button className="btn btn-quiet">Add</button>
      </form>
    </>
  );
}

function Rows<T>(props: {
  items: T[];
  /** Starts empty. Nothing is added to the profile until it is filled in and confirmed. */
  blank: T;
  isComplete: (item: T) => boolean;
  addLabel: string;
  confirmLabel: string;
  onChange: (v: T[] | null) => void;
  render: (item: T, edit: (v: T) => void) => React.ReactNode;
}) {
  const { items, onChange } = props;
  const [adding, setAdding] = useState<T | null>(null);
  // Stable ids, so removing a row never moves typed text into its neighbour.
  const [ids, setIds] = useState(() => items.map(() => crypto.randomUUID() as string));
  return (
    <div className="grid gap-4">
      {items.map((item, i) => (
        <div key={ids[i] ?? i} className="grid items-end gap-3 border-b border-line pb-4 sm:grid-cols-2">
          {props.render(item, (v) => onChange(items.map((x, j) => (j === i ? v : x))))}
          <button
            type="button"
            className="btn btn-quiet justify-self-start"
            onClick={() => {
              setIds(ids.filter((_, j) => j !== i));
              onChange(orNull(items.filter((_, j) => j !== i)));
            }}
          >
            Remove
          </button>
        </div>
      ))}
      {adding ? (
        <div className="grid items-end gap-3 sm:grid-cols-2">
          {props.render(adding, setAdding)}
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!props.isComplete(adding)}
              onClick={() => {
                setIds([...ids, crypto.randomUUID()]);
                onChange([...items, adding]);
                setAdding(null);
              }}
            >
              {props.confirmLabel}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setAdding(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-quiet justify-self-start" onClick={() => setAdding(props.blank)}>
          {props.addLabel}
        </button>
      )}
    </div>
  );
}

function DateInput({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  const [raw, setRaw] = useState(value ?? "");
  const valid = raw === "" || /^(19|20)\d{2}(-(0[1-9]|1[0-2]))?$/.test(raw);
  return (
    <label className="grid gap-1 text-sm">
      <span className="text-muted">{label}</span>
      <input
        className="input"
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
