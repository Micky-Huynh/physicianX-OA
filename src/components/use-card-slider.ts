"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createFlickReader } from "./wheel-flicks";

const SLIDE_MS = 450;
const SLIDE = `transform ${SLIDE_MS}ms cubic-bezier(0.25, 0.8, 0.3, 1)`;
/** A finger has to move this far before we decide it's swiping sideways. */
const DRAG_START_PX = 8;
/** Letting go past this share of a card, or this fast, moves on. Otherwise it goes back. */
const DRAG_SHARE = 0.2;
const DRAG_SPEED = 0.35;
const VISIBLE_SHARE = 0.4;

interface Drag {
  id: number;
  x: number;
  y: number;
  /** Where the row was when the finger went down. */
  from: number;
  isSideways: boolean;
  lastX: number;
  lastAt: number;
  speed: number;
}

/**
 * Moves a row of full-width cards one at a time. Native scrolling isn't used here: trackpad momentum carries on after
 * a card has been chosen, so the browser and the snapping pull against each other.
 */
export function useCardSlider(count: number) {
  const [active, setActive] = useState(0);
  /** Cards whose effects are playing or done. The one sliding away keeps its content until it's out of sight. */
  const [started, setStarted] = useState<number[]>([]);
  const track = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);

  const slideTo = (index: number, isInstant = false) => {
    if (!row.current) return;
    row.current.style.transition = isInstant ? "none" : SLIDE;
    row.current.style.transform = `translateX(${-index * 100}%)`;
    if (index === active) return;
    setActive(index);
    clearTimeout(settle.current);
    settle.current = setTimeout(() => setStarted([index]), isInstant ? 0 : SLIDE_MS);
  };

  const step = (direction: number) => slideTo(Math.min(Math.max(active + direction, 0), count - 1));
  const onFlick = useEffectEvent((direction: number) => {
    if (!drag.current) step(direction);
  });

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onWheel = createFlickReader((direction) => onFlick(direction));
    // React's own wheel listener can't stop the page from swiping back.
    el.addEventListener("wheel", onWheel, { passive: false });
    // The panel sits below the fold, so the first card waits until it can be seen.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setStarted((all) => (all.length ? all : [0]));
        observer.disconnect();
      },
      { threshold: VISIBLE_SHARE },
    );
    observer.observe(el);
    return () => {
      el.removeEventListener("wheel", onWheel);
      observer.disconnect();
      clearTimeout(settle.current);
    };
  }, []);

  /** For tabs and arrows, which jump when reduced motion is on. */
  const goTo = (index: number) => slideTo(index, window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  const onPointerDown = (e: React.PointerEvent) => {
    // A mouse keeps its normal behaviour, so text can be selected.
    if (e.pointerType === "mouse" || !e.isPrimary || !row.current) return;
    const from = new DOMMatrix(getComputedStyle(row.current).transform).m41;
    drag.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      from,
      isSideways: false,
      lastX: e.clientX,
      lastAt: e.timeStamp,
      speed: 0,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const width = track.current?.clientWidth;
    if (!d || !row.current || !width || e.pointerId !== d.id) return;
    const moved = e.clientX - d.x;
    if (!d.isSideways) {
      if (Math.abs(moved) < DRAG_START_PX || Math.abs(moved) <= Math.abs(e.clientY - d.y)) return;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const speed = (e.clientX - d.lastX) / Math.max(e.timeStamp - d.lastAt, 1);
    drag.current = { ...d, isSideways: true, lastX: e.clientX, lastAt: e.timeStamp, speed };
    // Never past the first or last card, or more than one card away.
    const furthest = Math.min(active + 1, count - 1) * -width;
    const nearest = Math.max(active - 1, 0) * -width;
    row.current.style.transition = "none";
    row.current.style.transform = `translateX(${Math.min(Math.max(d.from + moved, furthest), nearest)}px)`;
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    const width = track.current?.clientWidth;
    if (!d || !width || e.pointerId !== d.id) return;
    drag.current = null;
    if (!d.isSideways) return;
    const moved = e.clientX - d.x;
    const isFast = Math.abs(d.speed) > DRAG_SPEED && Math.sign(d.speed) === Math.sign(moved);
    const isOver = Math.abs(moved) > width * DRAG_SHARE || isFast;
    step(isOver ? -Math.sign(moved) : 0);
  };

  const onPointerCancel = () => {
    const wasSideways = drag.current?.isSideways;
    drag.current = null;
    if (wasSideways) step(0);
  };

  return { active, started, goTo, track, row, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel } };
}
