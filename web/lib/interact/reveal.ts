/**
 * Single shared IntersectionObserver manager for reveal units.
 *
 * Units only reveal once the global wake gate is `"awake"` AND the element
 * intersects the observer (`rootMargin: "0px 0px -10% 0px"`, threshold 0.08).
 * Observer disconnects automatically when no targets remain.
 */
import { getWakeState, subscribeWake } from "./wake";

export const REVEAL_ROOT_MARGIN = "0px 0px -10% 0px";
export const REVEAL_THRESHOLD = 0.08;
export const MAX_STAGGER_STEPS = 6;

/** Pure predicate: may a target reveal right now? */
export function shouldRevealNow(
  awake: boolean,
  intersecting: boolean,
): boolean {
  return awake && intersecting;
}

/** Cap stagger index to [0, MAX_STAGGER_STEPS]. */
export function clampStaggerIndex(index: number): number {
  if (!Number.isFinite(index) || index <= 0) {
    return 0;
  }
  return Math.min(MAX_STAGGER_STEPS, Math.floor(index));
}

interface RevealEntry {
  element: Element;
  onReveal: () => void;
  intersecting: boolean;
  revealed: boolean;
}

const entries = new Map<Element, RevealEntry>();
let sharedObserver: IntersectionObserver | null = null;
let wakeUnsub: (() => void) | null = null;

function flushReveals() {
  if (getWakeState() !== "awake") {
    return;
  }
  for (const [el, entry] of entries) {
    if (!entry.revealed && shouldRevealNow(true, entry.intersecting)) {
      entry.revealed = true;
      sharedObserver?.unobserve(el);
      entries.delete(el);
      entry.onReveal();
    }
  }
  disconnectIfEmpty();
}

function disconnectIfEmpty() {
  if (entries.size > 0) {
    return;
  }
  sharedObserver?.disconnect();
  sharedObserver = null;
  wakeUnsub?.();
  wakeUnsub = null;
}

function ensureObserver(): IntersectionObserver | null {
  if (typeof IntersectionObserver === "undefined") {
    return null;
  }
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (observed) => {
        const awake = getWakeState() === "awake";
        for (const record of observed) {
          const entry = entries.get(record.target);
          if (!entry || entry.revealed) {
            continue;
          }
          entry.intersecting = record.isIntersecting;
          if (shouldRevealNow(awake, record.isIntersecting)) {
            entry.revealed = true;
            sharedObserver?.unobserve(record.target);
            entries.delete(record.target);
            entry.onReveal();
          }
        }
        disconnectIfEmpty();
      },
      {
        rootMargin: REVEAL_ROOT_MARGIN,
        threshold: REVEAL_THRESHOLD,
      },
    );
  }
  if (!wakeUnsub) {
    wakeUnsub = subscribeWake(() => {
      flushReveals();
    });
  }
  return sharedObserver;
}

/**
 * Register `element` with the shared reveal observer.
 * Calls `onReveal()` once when the page is awake and `element` is in view.
 * Returns a cleanup function (Activity-safe).
 */
export function registerRevealTarget(
  element: Element,
  onReveal: () => void,
): () => void {
  const observer = ensureObserver();
  if (!observer) {
    // Fallback when IntersectionObserver is unavailable (e.g. legacy env).
    const unsub =
      getWakeState() === "awake"
        ? (() => {
            onReveal();
            return () => {};
          })()
        : subscribeWake(() => {
            if (getWakeState() === "awake") {
              onReveal();
            }
          });
    return unsub;
  }

  const entry: RevealEntry = {
    element,
    onReveal,
    intersecting: false,
    revealed: false,
  };
  entries.set(element, entry);
  observer.observe(element);

  return () => {
    const existing = entries.get(element);
    if (existing === entry) {
      sharedObserver?.unobserve(element);
      entries.delete(element);
      disconnectIfEmpty();
    }
  };
}
