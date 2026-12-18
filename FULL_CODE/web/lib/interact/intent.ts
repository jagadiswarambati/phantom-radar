/** Pure intent geometry helpers, cached chunk loader, and singleton rAF pointer manager. */

export interface RectLike {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Euclidean distance from a point (px, py) to a rectangle (0 when inside). */
export function pointToRectDistance(
  px: number,
  py: number,
  rect: RectLike,
): number {
  const dx =
    px < rect.left ? rect.left - px : px > rect.right ? px - rect.right : 0;
  const dy =
    py < rect.top ? rect.top - py : py > rect.bottom ? py - rect.bottom : 0;
  return Math.hypot(dx, dy);
}

/** Should an intent trigger fire given pointer distance, threshold, and once state? */
export function shouldFireIntent(params: {
  distancePx: number;
  thresholdPx: number;
  alreadyFired: boolean;
  once: boolean;
}): boolean {
  if (params.once && params.alreadyFired) {
    return false;
  }
  return params.distancePx <= params.thresholdPx;
}

/** Cache a dynamic import promise so a chunk is requested at most once. */
export function loadOnIntent<T>(importFn: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | null = null;
  return () => {
    if (cached === null) {
      cached = importFn().catch((err) => {
        // Clear failed promise so a later retry after transient network drop can succeed.
        cached = null;
        throw err;
      });
    }
    return cached;
  };
}

export interface IntentSubscription {
  element: Element;
  distance: number;
  once: boolean;
  onIntent: (reason: "proximity" | "focus" | "touch") => void;
  fired: boolean;
  cachedRect: RectLike | null;
}

const subscriptions = new Set<IntentSubscription>();
let listenersAttached = false;
let rafId: number | null = null;
let lastPointerX = 0;
let lastPointerY = 0;
let hasPointer = false;

function invalidateRects() {
  for (const sub of subscriptions) {
    sub.cachedRect = null;
  }
}

function flushProximity() {
  rafId = null;
  if (!hasPointer) {
    return;
  }
  for (const sub of subscriptions) {
    if (sub.once && sub.fired) {
      continue;
    }
    if (!sub.element.isConnected) {
      continue;
    }
    if (sub.cachedRect === null) {
      const r = sub.element.getBoundingClientRect();
      // Skip collapsed / hidden elements (e.g. Activity mode="hidden" or display:none).
      if (r.width === 0 && r.height === 0) {
        continue;
      }
      sub.cachedRect = {
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
      };
    }
    const dist = pointToRectDistance(
      lastPointerX,
      lastPointerY,
      sub.cachedRect,
    );
    if (
      shouldFireIntent({
        distancePx: dist,
        thresholdPx: sub.distance,
        alreadyFired: sub.fired,
        once: sub.once,
      })
    ) {
      sub.fired = true;
      sub.onIntent("proximity");
    }
  }
}

function handlePointerMove(event: PointerEvent) {
  lastPointerX = event.clientX;
  lastPointerY = event.clientY;
  hasPointer = true;
  if (rafId === null && typeof window !== "undefined") {
    rafId = window.requestAnimationFrame(flushProximity);
  }
}

function attachGlobalListeners() {
  if (listenersAttached || typeof window === "undefined") {
    return;
  }
  listenersAttached = true;
  window.addEventListener("pointermove", handlePointerMove, { passive: true });
  window.addEventListener("scroll", invalidateRects, {
    passive: true,
    capture: true,
  });
  window.addEventListener("resize", invalidateRects, { passive: true });
}

function detachGlobalListenersIfIdle() {
  if (
    !listenersAttached ||
    subscriptions.size > 0 ||
    typeof window === "undefined"
  ) {
    return;
  }
  listenersAttached = false;
  window.removeEventListener("pointermove", handlePointerMove);
  window.removeEventListener("scroll", invalidateRects, true);
  window.removeEventListener("resize", invalidateRects);
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
}

/** Register an element for proximity + focus + touch intent detection. Activity-safe cleanup. */
export function registerIntentTarget(params: {
  element: Element;
  distance: number;
  once: boolean;
  onIntent: (reason: "proximity" | "focus" | "touch") => void;
}): () => void {
  const sub: IntentSubscription = {
    element: params.element,
    distance: params.distance,
    once: params.once,
    onIntent: params.onIntent,
    fired: false,
    cachedRect: null,
  };
  subscriptions.add(sub);
  attachGlobalListeners();

  const onFocus = () => {
    if (sub.once && sub.fired) {
      return;
    }
    sub.fired = true;
    sub.onIntent("focus");
  };
  const onTouch = () => {
    if (sub.once && sub.fired) {
      return;
    }
    sub.fired = true;
    sub.onIntent("touch");
  };

  params.element.addEventListener("focusin", onFocus, { passive: true });
  params.element.addEventListener("touchstart", onTouch, { passive: true });

  return () => {
    subscriptions.delete(sub);
    params.element.removeEventListener("focusin", onFocus);
    params.element.removeEventListener("touchstart", onTouch);
    detachGlobalListenersIfIdle();
  };
}
