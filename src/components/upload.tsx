"use client";

import { useRef, useState } from "react";
import type { Profile } from "@/lib/profile";

export interface Confirmed {
  profile: Profile;
  revision: number;
  asOf: string;
}

/** Everything belonging to one CV, so switching between CVs loses nothing. */
export interface CvEntry {
  id: string;
  file: File;
  status: "ready" | "queued" | "reading" | "read";
  /** Ticked to send. Only matters before the CV has been read. */
  selected: boolean;
  error?: string;
  notice?: string;
  draft?: Profile;
  baseline?: Profile;
  confirmed?: Confirmed;
  applyTn: boolean;
  /** Where the matches were saved, or that saving failed. */
  saved?: { file: string } | "saving" | "failed";
}

interface Props {
  cvs: CvEntry[];
  activeId: string | null;
  busy: boolean;
  onAdd: (files: File[]) => void;
  onSelect: (id: string, on: boolean) => void;
  onUse: (id: string | null) => void;
  onRemove: (id: string) => void;
  onSend: () => void;
  onCancel: () => void;
  onContinue: () => void;
}

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export function Upload(props: Props) {
  const { cvs, activeId, busy } = props;
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const unread = cvs.filter((c) => c.status !== "read");
  const read = cvs.filter((c) => c.status === "read");
  const toSend = unread.filter((c) => c.selected).length;
  const active = read.find((c) => c.id === activeId);
  const reading = cvs.find((c) => c.status === "reading");

  return (
    <section className="py-8 sm:py-14">
      <h1 tabIndex={-1} className="max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
        See which jobs fit you, and why
      </h1>
      <p className="mt-4 max-w-xl text-muted">
        Add a CV and we&apos;ll draft a profile. You check it, then we compare it with 12 roles.
      </p>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          props.onAdd([...e.dataTransfer.files]);
        }}
        className={`panel mt-8 flex flex-col items-center justify-center gap-4 border-dashed p-6 text-center ${cvs.length ? "" : "min-h-56"} ${dragging ? "border-brand-soft bg-raised" : ""}`}
      >
        <input
          ref={input}
          type="file"
          multiple
          accept="application/pdf,.pdf"
          className="sr-only"
          tabIndex={-1}
          aria-label="CV files"
          onChange={(e) => {
            props.onAdd([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        <button type="button" className={`btn ${cvs.length ? "btn-quiet" : "btn-primary"}`} onClick={() => input.current?.click()}>
          {cvs.length ? "Add more CVs" : "Choose CVs"}
        </button>
        <p className="text-sm text-muted">Or drop them here. PDF, up to 5 MB and 10 pages each. Adding a file doesn&apos;t send it.</p>
      </div>

      <p role="status" className="sr-only">
        {reading ? `Reading ${reading.file.name}` : ""}
      </p>

      {unread.length > 0 && (
        <fieldset className="mt-8">
          <legend className="text-lg font-medium">Choose which CVs to send</legend>
          <ul className="mt-3 grid gap-3">
            {unread.map((cv) => (
              <Row key={cv.id} cv={cv} busy={busy} onRemove={props.onRemove}>
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-brand"
                  checked={cv.selected}
                  disabled={busy}
                  onChange={(e) => props.onSelect(cv.id, e.target.checked)}
                />
              </Row>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-primary" disabled={busy || !toSend} onClick={props.onSend}>
              {busy ? "Reading" : toSend ? `Send ${toSend} ${toSend === 1 ? "CV" : "CVs"}` : "Select a CV to send"}
            </button>
            {busy && (
              <button type="button" className="btn btn-quiet" onClick={props.onCancel}>
                Cancel
              </button>
            )}
          </div>
        </fieldset>
      )}

      {read.length > 0 && (
        <fieldset className="mt-8">
          <legend className="text-lg font-medium">Choose which profile to use</legend>
          <p className="mt-1 text-sm text-muted">One at a time. Your edits to each CV are kept while this page is open.</p>
          <ul className="mt-3 grid gap-3">
            {read.map((cv) => (
              <Row key={cv.id} cv={cv} busy={busy} highlight={cv.id === activeId} onRemove={props.onRemove}>
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-brand"
                  checked={cv.id === activeId}
                  onChange={(e) => props.onUse(e.target.checked ? cv.id : null)}
                />
              </Row>
            ))}
          </ul>
          <button type="button" className={`btn mt-4 ${toSend ? "btn-quiet" : "btn-primary"}`} disabled={busy || !active} onClick={props.onContinue}>
            {!active ? "Select a profile" : active.confirmed && active.draft === active.confirmed.profile ? "See matches" : "Review profile"}
          </button>
        </fieldset>
      )}

      <p className="mt-8 max-w-xl text-sm text-muted">
        This is a demo, so use sample CVs rather than real ones. The CVs you send go to an AI service to be read. This app
        doesn&apos;t save the CVs, but it does save your match results as a JSON file.
      </p>
    </section>
  );
}

function Row(props: { cv: CvEntry; busy: boolean; highlight?: boolean; onRemove: (id: string) => void; children: React.ReactNode }) {
  const { cv } = props;
  const state = {
    ready: "Not sent",
    queued: "Waiting",
    reading: "Reading, usually a few seconds",
    read: cv.confirmed ? "Reviewed" : "Read, not reviewed yet",
  }[cv.status];
  return (
    <li className={`panel flex items-center gap-3 p-4 ${props.highlight ? "border-brand-soft" : ""}`}>
      <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
        {props.children}
        <span className="min-w-0">
          <span className="block text-sm font-medium break-all">{cv.file.name}</span>
          <span className="block text-sm text-muted">
            {size(cv.file.size)}. {state}.
          </span>
          {cv.error && (
            <span role="alert" className="mt-1 block text-sm text-bad">
              {cv.error}
            </span>
          )}
        </span>
      </label>
      <button type="button" className="btn btn-quiet shrink-0" disabled={props.busy} onClick={() => props.onRemove(cv.id)}>
        Remove<span className="sr-only"> {cv.file.name}</span>
      </button>
    </li>
  );
}
