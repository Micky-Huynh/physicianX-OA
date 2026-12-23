/** Movement needed before a trackpad gesture counts as a flick. */
const TRIGGER_PX = 24;
/** A pause this long means the last flick is over. Shorter gaps can just be a busy page delivering momentum late. */
const QUIET_MS = 300;
/** A second flick is only looked for once the first has had time to peak. */
const MIN_GAP_MS = 220;
/** Momentum only fades. Fading below this share of its peak, then rising again, means a new flick. */
const FADED_SHARE = 0.6;
const RISE_FACTOR = 1.6;
const RISE_PX = 8;
/** The rise has to last, because late events arriving in a bunch look like a short burst of speed. */
const RISE_MS = 60;
const LINE_PX = 16;
/** Speeds are per frame, averaged over about this long. Events arrive unevenly and merged, so one alone can mislead. */
const FRAME_MS = 16;
const SMOOTH_MS = 50;

interface Gesture {
  direction: number;
  lastAt: number;
  firedAt: number;
  travelled: number;
  hasFired: boolean;
  speed: number;
  peak: number;
  floor: number;
  /** When the current rise began, if there is one. */
  risingAt: number | null;
}

const start = (direction: number, at: number): Gesture => ({
  direction,
  lastAt: at,
  firedAt: 0,
  travelled: 0,
  hasFired: false,
  speed: 0,
  peak: 0,
  floor: Infinity,
  risingAt: null,
});

/** Turns a stream of wheel events into single flicks, so the momentum after one never counts as another. */
export function createFlickReader(onFlick: (direction: number) => void) {
  let gesture: Gesture | null = null;

  return (e: WheelEvent) => {
    if (e.ctrlKey) return; // Pinch to zoom.
    const isSideways = e.shiftKey && !e.deltaX;
    const x = isSideways ? e.deltaY : e.deltaX;
    const y = isSideways ? 0 : e.deltaY;
    if (Math.abs(x) <= Math.abs(y)) return; // Vertical scrolling stays with the page.
    e.preventDefault();

    const delta = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? x * LINE_PX : x;
    const direction = Math.sign(delta);
    const at = e.timeStamp;
    const isNew = !gesture || at - gesture.lastAt > QUIET_MS || direction !== gesture.direction;
    const g = isNew || !gesture ? start(direction, at) : gesture;
    const elapsed = isNew ? FRAME_MS : Math.max(at - g.lastAt, 1);
    const pace = (Math.abs(delta) / elapsed) * FRAME_MS;
    const speed = g.speed + (pace - g.speed) * (1 - Math.exp(-elapsed / SMOOTH_MS));
    const peak = Math.max(g.peak, speed);
    // A late event looks slow but is full size, so fading needs both to drop.
    const level = Math.max(speed, Math.abs(delta));
    const floor = level < peak * FADED_SHARE ? Math.min(g.floor, level) : g.floor;
    const isRising = g.hasFired && at - g.firedAt > MIN_GAP_MS && speed > floor * RISE_FACTOR + RISE_PX;
    const risingAt = isRising ? (g.risingAt ?? at) : null;
    const isSecondFlick = risingAt !== null && at - risingAt >= RISE_MS;

    const current = isSecondFlick ? { ...start(direction, at), speed, peak: speed } : { ...g, lastAt: at, speed, peak, floor, risingAt };
    const travelled = current.travelled + Math.abs(delta);
    const isFlick = !current.hasFired && travelled >= TRIGGER_PX;
    gesture = { ...current, travelled, hasFired: current.hasFired || isFlick, firedAt: isFlick ? at : current.firedAt };
    if (isFlick) onFlick(direction);
  };
}
