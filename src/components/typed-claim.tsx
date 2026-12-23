"use client";

import { useEffect, useState } from "react";
import { TYPE_MS } from "./typed-headline";

/** Two grid items: a claim that types once and stops, and the line under it. Mount it again to retype. */
export function TypedClaim({ title, text, playing }: { title: string; text: string; playing: boolean }) {
  const [shown, setShown] = useState(0);
  const isDone = shown === title.length;

  useEffect(() => {
    if (!playing || isDone) return;
    const timer = setTimeout(() => setShown(shown + 1), TYPE_MS);
    return () => clearTimeout(timer);
  }, [playing, shown, isDone]);

  const last = Math.max(shown - 1, 0);
  return (
    <>
      <h2 className="display text-3xl sm:self-end">
        <span className="sr-only">{title}</span>
        {/* The whole claim is laid out from the start, so words never jump between lines. */}
        <span aria-hidden data-testid="claim" data-shown={shown}>
          {title.slice(0, last)}
          <span className="relative">
            <span className={shown ? "" : "opacity-0"}>{title[last]}</span>
            {!isDone && (
              <span
                data-keep-motion
                className={`typing-cursor absolute top-[0.1em] h-[1em] w-[3px] bg-white ${shown ? "left-full ml-0.5" : "left-0"}`}
              />
            )}
          </span>
          <span className="opacity-0">{title.slice(last + 1)}</span>
        </span>
      </h2>
      <p className="mt-3 text-muted-foreground sm:col-start-1">{text}</p>
    </>
  );
}
