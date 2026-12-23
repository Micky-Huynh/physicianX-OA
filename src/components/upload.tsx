"use client";

import { useRef, useState } from "react";

export interface UploadError {
  message: string;
  retryable: boolean;
}

interface Props {
  busy: boolean;
  error: UploadError | null;
  onFile: (file: File) => void;
  onCancel: () => void;
}

export function Upload({ busy, error, onFile, onCancel }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);

  const choose = (f: File | undefined) => {
    if (!f || busy) return;
    setFile(f);
    onFile(f);
  };

  return (
    <section className="py-8 sm:py-14">
      <h1 tabIndex={-1} className="max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
        See which jobs fit you, and why
      </h1>
      <p className="mt-4 max-w-xl text-muted">
        Upload your CV and we&apos;ll draft your profile. You check it, then we compare it with 12 roles.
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
          choose(e.dataTransfer.files[0]);
        }}
        className={`panel mt-8 flex min-h-56 flex-col items-center justify-center gap-4 border-dashed p-6 text-center ${dragging ? "border-brand-soft bg-raised" : ""}`}
      >
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          tabIndex={-1}
          aria-label="CV file"
          onChange={(e) => {
            choose(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <div role="status" className={busy ? "" : "sr-only"}>
          {busy && (
            <>
              <p className="font-medium">Reading your CV</p>
              <p className="mt-1 text-sm break-all text-muted">{file?.name}</p>
              <p className="mt-3 text-sm text-muted">This usually takes a few seconds, or longer for a scan.</p>
            </>
          )}
        </div>
        {busy ? (
          <button type="button" className="btn btn-quiet" onClick={onCancel}>
            Cancel
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-primary" onClick={() => input.current?.click()}>
              Choose your CV
            </button>
            <p className="text-sm text-muted">Or drop it here. PDF, up to 5 MB and 10 pages.</p>
          </>
        )}
      </div>

      {error && !busy && (
        <div role="alert" className="mt-4 rounded-xl border border-bad/60 p-4 text-sm">
          <p>{error.message}</p>
          {error.retryable && file && (
            <button type="button" className="btn btn-quiet mt-3" onClick={() => onFile(file)}>
              Try again
            </button>
          )}
        </div>
      )}

      <p className="mt-6 max-w-xl text-sm text-muted">
        This is a demo, so use a sample CV rather than a real one. Files are sent to an AI service to be read, and this app
        doesn&apos;t save them.
      </p>
    </section>
  );
}
