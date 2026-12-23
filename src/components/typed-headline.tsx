"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/** The line that stays put, and the endings typed under it. Keep endings short enough for one line on a phone. */
const OPENING = "Find a physician job that";
const ENDINGS = ["fits your training", "supports your visa", "is in the right state", "needs no new licence", "suits your experience"];

/** Shared by everything on the home screen that types. */
export const TYPE_MS = 105;
const DELETE_MS = 70;
const HOLD_MS = 1200;
const GAP_MS = 450;

interface Step {
  index: number;
  /** Characters on screen. */
  shown: number;
  deleting: boolean;
}

/** The next frame, and how long to wait before showing it. */
function advance({ index, shown, deleting }: Step): [Step, number] {
  if (deleting && shown === 0) return [{ index: (index + 1) % ENDINGS.length, shown: 1, deleting: false }, GAP_MS];
  if (deleting) return [{ index, shown: shown - 1, deleting }, DELETE_MS];
  if (shown === ENDINGS[index].length) return [{ index, shown: shown - 1, deleting: true }, HOLD_MS];
  return [{ index, shown: shown + 1, deleting }, TYPE_MS];
}

function watchVisibility(notify: () => void) {
  document.addEventListener("visibilitychange", notify);
  return () => document.removeEventListener("visibilitychange", notify);
}

/**
 * The home headline: a fixed line with its ending typed, deleted and retyped below it.
 * It types even when reduced motion is on, because nothing slides or zooms.
 * The typing is decorative: screen readers get one fixed heading.
 */
export function TypedHeadline({ stopped }: { stopped: boolean }) {
  const [step, setStep] = useState<Step>({ index: 0, shown: 0, deleting: false });
  const isHidden = useSyncExternalStore(
    watchVisibility,
    () => document.hidden,
    () => false,
  );
  const running = !stopped && !isHidden;

  useEffect(() => {
    if (!running) return;
    const [next, wait] = advance(step);
    const timer = setTimeout(() => setStep(next), wait);
    return () => clearTimeout(timer);
  }, [step, running]);

  // Never rest on half a word.
  const ending = ENDINGS[step.index];
  const typed = stopped ? ending : ending.slice(0, step.shown);

  return (
    <h1 tabIndex={-1} className="tracking-tight">
      <span className="sr-only">Find a physician job that fits you</span>
      <span aria-hidden className="block text-[1.625rem] leading-tight font-semibold sm:text-[2.75rem]">
        {OPENING}
      </span>
      {/* One fixed-height line, so nothing below moves while it types. */}
      <span
        aria-hidden
        data-testid="typed-line"
        className="mt-1 flex h-[1.3em] items-center justify-center text-[min(2.125rem,10.6vw)] whitespace-pre text-brand-soft sm:text-[3.5rem]"
      >
        {typed}
        <span data-testid="cursor" data-keep-motion className="typing-cursor ml-1 h-[1em] w-[3px] shrink-0 bg-white sm:w-1" />
      </span>
    </h1>
  );
}
