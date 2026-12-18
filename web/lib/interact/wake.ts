/**
 * Pure, SSR-safe wake-on-interaction store and predicates (no React).
 *
 * First paint ships `<html data-wake="asleep">`. On the first trusted user
 * interaction (pointer travel >= 6px, wheel, touch, pointerdown, real scroll
 * >= 2px after 400ms, keydown, or focusin), the singleton wakes once, writes
 * `data-wake="awake"` to `<html>`, removes all listeners, and stays awake for
 * client-side navigations and bfcache restores.
 */

export const WAKE_ATTR = "data-wake";
export const POINTER_WAKE_THRESHOLD_PX = 6;
export const SCROLL_WAKE_MIN_DELTA_PX = 2;
export const SCROLL_WAKE_MIN_ELAPSED_MS = 400;

export type WakeState = "asleep" | "awake";

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

/** Pure predicate: should cumulative pointer travel wake the UI? */
export function shouldWakeFromPointer(
  prev: Point2D | null,
  next: Point2D,
  thresholdPx = POINTER_WAKE_THRESHOLD_PX,
): { shouldWake: boolean; deltaPx: number } {
  if (prev === null) {
    return { shouldWake: false, deltaPx: 0 };
  }
  const deltaPx = Math.hypot(next.x - prev.x, next.y - prev.y);
  return { shouldWake: deltaPx >= thresholdPx, deltaPx };
}

/** Pure predicate: should a scroll event wake the UI (ignores load restoration)? */
export function shouldWakeFromScroll(
  scrollY: number,
  initialY: number,
  elapsedMs: number,
  minDeltaPx = SCROLL_WAKE_MIN_DELTA_PX,
  minElapsedMs = SCROLL_WAKE_MIN_ELAPSED_MS,
): boolean {
  if (elapsedMs < minElapsedMs) {
    return false;
  }
  return Math.abs(scrollY - initialY) >= minDeltaPx;
}

let currentState: WakeState = "asleep";
const listeners = new Set<() => void>();
let activeCleanup: (() => void) | null = null;

function applyDomState(state: WakeState): void {
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.setAttribute(WAKE_ATTR, state);
  }
}

export function getWakeState(): WakeState {
  return currentState;
}

export function subscribeWake(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Idempotently wake the UI, update `<html data-wake="awake">`, and notify listeners. */
export function wake(): void {
  if (currentState === "awake") {
    return;
  }
  currentState = "awake";
  applyDomState("awake");
  if (activeCleanup) {
    const cleanup = activeCleanup;
    activeCleanup = null;
    cleanup();
  }
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Attach wake listeners to `target` (defaults to `window`).
 * Returns an idempotent cleanup function. Already-awake calls are no-ops.
 */
export function attachWakeListeners(
  target: Window | EventTarget = typeof window !== "undefined"
    ? window
    : (undefined as unknown as EventTarget),
): () => void {
  if (!target || currentState === "awake") {
    return () => {};
  }
  if (activeCleanup) {
    return activeCleanup;
  }

  const isWindow = typeof Window !== "undefined" && target instanceof Window;
  const attachedAt =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  const initialScrollY = isWindow ? target.scrollY : 0;
  let lastPointer: Point2D | null = null;
  let cumulativeTravel = 0;

  const finishWake = () => {
    wake();
  };

  const onPointerMove = (e: Event) => {
    const pe = e as PointerEvent;
    if (!pe.isTrusted) {
      return;
    }
    const next: Point2D = { x: pe.clientX, y: pe.clientY };
    const step = shouldWakeFromPointer(lastPointer, next, 0);
    lastPointer = next;
    cumulativeTravel += step.deltaPx;
    if (cumulativeTravel >= POINTER_WAKE_THRESHOLD_PX) {
      finishWake();
    }
  };

  const onScroll = () => {
    const now =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    const y = isWindow ? target.scrollY : 0;
    if (shouldWakeFromScroll(y, initialScrollY, now - attachedAt)) {
      finishWake();
    }
  };

  const onImmediate = () => {
    finishWake();
  };

  const onKeyDown = (e: Event) => {
    const ke = e as KeyboardEvent;
    if (ke.isTrusted === false) {
      return;
    }
    finishWake();
  };

  target.addEventListener("pointermove", onPointerMove, { passive: true });
  target.addEventListener("wheel", onImmediate, { passive: true });
  target.addEventListener("touchstart", onImmediate, { passive: true });
  target.addEventListener("touchmove", onImmediate, { passive: true });
  target.addEventListener("pointerdown", onImmediate, { passive: true });
  target.addEventListener("scroll", onScroll, { passive: true });
  target.addEventListener("keydown", onKeyDown);
  target.addEventListener("focusin", onImmediate);

  const cleanup = () => {
    target.removeEventListener("pointermove", onPointerMove);
    target.removeEventListener("wheel", onImmediate);
    target.removeEventListener("touchstart", onImmediate);
    target.removeEventListener("touchmove", onImmediate);
    target.removeEventListener("pointerdown", onImmediate);
    target.removeEventListener("scroll", onScroll);
    target.removeEventListener("keydown", onKeyDown);
    target.removeEventListener("focusin", onImmediate);
    if (activeCleanup === cleanup) {
      activeCleanup = null;
    }
  };

  activeCleanup = cleanup;
  return cleanup;
}

/** Reset singleton state — strictly for unit tests. */
export function resetWakeForTests(): void {
  if (activeCleanup) {
    const c = activeCleanup;
    activeCleanup = null;
    c();
  }
  currentState = "asleep";
  listeners.clear();
  applyDomState("asleep");
}
