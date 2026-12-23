"use client";

import { LoaderCircleIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";
import type { Profile } from "@/lib/profile";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { HowItWorks } from "./how-it-works";
import { TypedHeadline } from "./typed-headline";

export interface Confirmed {
  profile: Profile;
  revision: number;
  asOf: string;
}

/** Everything belonging to one CV, so switching between CVs loses nothing. */
export interface CvEntry {
  id: string;
  file: File;
  /** "unread" means its reading was cancelled. */
  status: "queued" | "reading" | "read" | "failed" | "unread";
  error?: string;
  /** False when sending the same file again can't help. */
  canRetry?: boolean;
  notice?: string;
  draft?: Profile;
  baseline?: Profile;
  confirmed?: Confirmed;
  applyTn: boolean;
  /** Where the matches were saved, or that saving failed. */
  saved?: { file: string } | "saving" | "failed";
}

/** True when the matches on record still reflect the profile. */
export const isUpToDate = (cv: CvEntry) => !!cv.confirmed && cv.draft === cv.confirmed.profile;

interface Props {
  cvs: CvEntry[];
  busy: boolean;
  /** Reads the files straight away. */
  onAdd: (files: File[]) => void;
  /** Reads the failed files again, where that could help. */
  onRetry: () => void;
  /** Reads CVs whose reading was cancelled. */
  onRead: (cvs: CvEntry[]) => void;
  onOpen: (cv: CvEntry) => void;
  onRemove: (id: string) => void;
  onCancel: () => void;
}

export function Upload({ cvs, busy, onAdd, onRetry, onRead, onOpen, onRemove, onCancel }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const unread = cvs.filter((c) => c.status === "unread");
  const read = cvs.filter((c) => c.status === "read");
  const failed = busy ? [] : cvs.filter((c) => c.status === "failed");
  const reading = cvs.find((c) => c.status === "reading");
  const waiting = cvs.filter((c) => c.status === "queued").length;

  return (
    <section>
      <div className="glow -mx-4 rounded-b-3xl px-4 pt-12 pb-12 text-center sm:mx-0 sm:pt-20 sm:pb-16">
        <TypedHeadline stopped={busy} />
        <p className="mx-auto mt-5 max-w-lg text-lg text-balance text-white/85">Add your CV and see which of 12 jobs fit you, and why.</p>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(!busy);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!busy) onAdd([...e.dataTransfer.files]);
          }}
          className={cn(
            "composer mx-auto mt-8 flex max-w-2xl flex-col items-center justify-between gap-4 p-5 sm:flex-row sm:pl-7 sm:text-left",
            dragging && "bg-brand/40",
          )}
        >
          <input
            ref={input}
            type="file"
            multiple
            accept="application/pdf,.pdf"
            className="sr-only"
            tabIndex={-1}
            aria-label="CV files"
            disabled={busy}
            onChange={(e) => {
              onAdd([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
          <div className="flex min-w-0 items-center gap-4">
            {busy && <LoaderCircleIcon aria-hidden className="size-6 shrink-0 animate-spin text-brand-soft" />}
            <div className="min-w-0">
              <p role="status" className="break-all">
                {busy ? (reading?.file.name ?? "Your CV") : failed.length ? "" : "Drop your CV here"}
                {busy && <span className="sr-only">. </span>}
                {busy && (
                  <span className="block text-sm break-normal text-muted-foreground">
                    Reading your CV, usually a few seconds{waiting > 0 && `. ${waiting} more waiting`}
                  </span>
                )}
              </p>
              {!busy && !failed.length && (
                <p className="text-sm text-muted-foreground">PDF, up to 5 MB and 10 pages. We read it as soon as you add it.</p>
              )}
              {failed.length > 0 && (
                <ul role="alert" className="grid gap-2">
                  {failed.map((cv) => (
                    <li key={cv.id}>
                      <span className="break-all">{cv.file.name}</span>
                      <span className="block text-sm text-bad">{cv.error}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap justify-center gap-2">
            {busy ? (
              <Button variant="outline" onClick={onCancel}>
                Cancel
              </Button>
            ) : (
              <>
                {failed.some((c) => c.canRetry) && <Button onClick={onRetry}>Try again</Button>}
                <Button variant={failed.some((c) => c.canRetry) ? "outline" : "default"} onClick={() => input.current?.click()}>
                  {failed.length ? "Choose another CV" : "Choose CV"}
                </Button>
              </>
            )}
          </div>
        </div>

        {unread.length > 0 && <UnreadCvs cvs={unread} busy={busy} onRead={onRead} onRemove={onRemove} />}
        {read.length > 0 && <AddedCvs cvs={read} busy={busy} onOpen={onOpen} onRemove={onRemove} />}

        <p className="mx-auto mt-6 max-w-2xl text-sm text-white/80">
          This is a demo, so use sample CVs only. Adding a CV sends it to an AI service to be read. We save your match results as a JSON
          file, but not the CV.
        </p>
      </div>

      <HowItWorks />
    </section>
  );
}

function UnreadCvs({ cvs, busy, onRead, onRemove }: Pick<Props, "cvs" | "busy" | "onRead" | "onRemove">) {
  return (
    <div className="mx-auto mt-6 max-w-2xl text-sm">
      <h2 id="unread-cvs">Not read yet. Nothing more is sent until you choose Read.</h2>
      <ul aria-labelledby="unread-cvs" className="mt-2 grid justify-center gap-2">
        {cvs.map((cv) => (
          <li key={cv.id} className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-left" title={cv.file.name}>
              {cv.file.name}
            </span>
            <Button variant="outline" disabled={busy} onClick={() => onRead([cv])}>
              Read<span className="sr-only"> {cv.file.name}</span>
            </Button>
            <RemoveButton cv={cv} busy={busy} onRemove={onRemove} />
          </li>
        ))}
      </ul>
      {cvs.length > 1 && (
        <Button className="mt-3" disabled={busy} onClick={() => onRead(cvs)}>
          Read all {cvs.length}
        </Button>
      )}
    </div>
  );
}

function RemoveButton({ cv, busy, onRemove }: { cv: CvEntry } & Pick<Props, "busy" | "onRemove">) {
  return (
    <Button variant="ghost" className="min-w-11 px-0" aria-label={`Remove ${cv.file.name}`} disabled={busy} onClick={() => onRemove(cv.id)}>
      <XIcon aria-hidden />
    </Button>
  );
}

function AddedCvs({ cvs, busy, onOpen, onRemove }: Pick<Props, "cvs" | "busy" | "onOpen" | "onRemove">) {
  return (
    <div className="mx-auto mt-6 max-w-2xl text-sm">
      <h2 id="added-cvs">Open a CV you&apos;ve already added</h2>
      <ul aria-labelledby="added-cvs" className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-2">
        {cvs.map((cv) => (
          <li key={cv.id} className="flex max-w-full min-w-0 items-center">
            <Button variant="outline" className="min-w-0 shrink" title={cv.file.name} disabled={busy} onClick={() => onOpen(cv)}>
              <span className="max-w-56 truncate">{cv.file.name}</span>
            </Button>
            <RemoveButton cv={cv} busy={busy} onRemove={onRemove} />
          </li>
        ))}
      </ul>
    </div>
  );
}
