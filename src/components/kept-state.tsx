"use client";

import { createContext, useContext, useMemo, useState } from "react";

interface Kept {
  values: Record<string, unknown>;
  keep: (key: string, value: unknown) => void;
}

const KeptContext = createContext<Kept | null>(null);

/** Holds unfinished work, so switching tabs doesn't throw it away. It lasts as long as this provider is on screen. */
export function KeptStateProvider({ children }: { children: React.ReactNode }) {
  const [values, setValues] = useState<Record<string, unknown>>({});
  const kept = useMemo<Kept>(() => ({ values, keep: (key, value) => setValues((all) => ({ ...all, [key]: value })) }), [values]);
  return <KeptContext value={kept}>{children}</KeptContext>;
}

/** Like useState, but the value survives the component leaving the screen. */
export function useKeptState<T>(key: string, initial: T): [T, (value: T) => void] {
  const kept = useContext(KeptContext);
  if (!kept) throw new Error("useKeptState needs a KeptStateProvider above it.");
  return [key in kept.values ? (kept.values[key] as T) : initial, (value) => kept.keep(key, value)];
}
