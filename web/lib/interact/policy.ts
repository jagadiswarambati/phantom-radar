/** SSR-safe capability & user-preference policy for progressive enhancement. */

export interface InteractionPolicy {
  readonly canHover: boolean;
  readonly prefersReducedMotion: boolean;
  readonly saveData: boolean;
  readonly slowConnection: boolean;
  readonly liteMode: boolean;
}

export interface PolicyEnvInput {
  readonly canHover: boolean;
  readonly prefersReducedMotion: boolean;
  readonly saveData: boolean;
  readonly effectiveType?: string | null;
}

export const DEFAULT_SSR_POLICY: InteractionPolicy = {
  canHover: false,
  prefersReducedMotion: false,
  saveData: false,
  slowConnection: false,
  liteMode: false,
};

const SLOW_EFFECTIVE_TYPES = new Set(["slow-2g", "2g", "3g"]);

export function isSlowEffectiveType(effectiveType?: string | null): boolean {
  if (!effectiveType) {
    return false;
  }
  return SLOW_EFFECTIVE_TYPES.has(effectiveType.trim().toLowerCase());
}

/** Pure policy computation (unit-testable in node env). */
export function computeInteractionPolicy(
  input: PolicyEnvInput,
): InteractionPolicy {
  const slowConnection = isSlowEffectiveType(input.effectiveType);
  const liteMode =
    input.prefersReducedMotion || input.saveData || slowConnection;
  return {
    canHover: Boolean(input.canHover),
    prefersReducedMotion: Boolean(input.prefersReducedMotion),
    saveData: Boolean(input.saveData),
    slowConnection,
    liteMode,
  };
}

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

function getConnection(): NetworkInformationLike | undefined {
  if (typeof navigator === "undefined") {
    return undefined;
  }
  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    mozConnection?: NetworkInformationLike;
    webkitConnection?: NetworkInformationLike;
  };
  return nav.connection ?? nav.mozConnection ?? nav.webkitConnection;
}

function matchQuery(query: string): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia(query).matches;
}

/** Read current browser interaction policy synchronously (SSR-safe). */
export function readInteractionPolicy(): InteractionPolicy {
  if (typeof window === "undefined") {
    return DEFAULT_SSR_POLICY;
  }
  const conn = getConnection();
  return computeInteractionPolicy({
    canHover: matchQuery("(hover: hover) and (pointer: fine)"),
    prefersReducedMotion: matchQuery("(prefers-reduced-motion: reduce)"),
    saveData: Boolean(conn?.saveData),
    effectiveType: conn?.effectiveType ?? null,
  });
}

/** Should background idle preloading (e.g. command palette at 4 s) run? */
export function shouldIdlePreload(policy: InteractionPolicy): boolean {
  return !policy.saveData && !policy.slowConnection;
}

/** Subscribe to media query & network changes (Activity-safe cleanup). */
export function subscribeInteractionPolicy(onChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const cleanups: Array<() => void> = [];
  if (typeof window.matchMedia === "function") {
    for (const q of [
      "(hover: hover) and (pointer: fine)",
      "(prefers-reduced-motion: reduce)",
    ]) {
      const mq = window.matchMedia(q);
      mq.addEventListener("change", onChange);
      cleanups.push(() => mq.removeEventListener("change", onChange));
    }
  }
  const conn = getConnection();
  if (conn?.addEventListener && conn?.removeEventListener) {
    conn.addEventListener("change", onChange);
    cleanups.push(() => conn.removeEventListener?.("change", onChange));
  }
  return () => {
    for (const fn of cleanups) {
      fn();
    }
  };
}
