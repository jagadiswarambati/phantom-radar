"use client";

import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { registerIntentTarget } from "./intent";
import {
  DEFAULT_SSR_POLICY,
  readInteractionPolicy,
  subscribeInteractionPolicy,
  type InteractionPolicy,
} from "./policy";
import { getWakeState, subscribeWake, type WakeState } from "./wake";

export interface UseIntentOptions {
  /** Proximity distance in pixels around the target rect. */
  distance?: number;
  /** Called once (when once=true) on proximity, focus, or touchstart. */
  onIntent: (reason: "proximity" | "focus" | "touch") => void;
  /** Fire only once per mounted/visible lifecycle (default true). */
  once?: boolean;
  /** Disable registration dynamically. */
  enabled?: boolean;
}

/**
 * Fires `onIntent` when the pointer enters `distance` px of `ref`, on keyboard
 * focus, or on touchstart. Activity-safe: cleans up when hidden, re-arms on show.
 */
export function useIntent<T extends Element>(
  ref: RefObject<T | null>,
  options: UseIntentOptions,
): void {
  const { distance = 160, once = true, enabled = true, onIntent } = options;
  const callbackRef = useRef(onIntent);

  useEffect(() => {
    callbackRef.current = onIntent;
  });

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const el = ref.current;
    if (!el) {
      return;
    }
    return registerIntentTarget({
      element: el,
      distance,
      once,
      onIntent: (reason) => callbackRef.current(reason),
    });
  }, [ref, distance, once, enabled]);
}

// Cache snapshot object so useSyncExternalStore gets referential stability.
let lastKey = "";
let lastSnapshot: InteractionPolicy = DEFAULT_SSR_POLICY;

function getPolicySnapshot(): InteractionPolicy {
  const next = readInteractionPolicy();
  const key = `${next.canHover}|${next.prefersReducedMotion}|${next.saveData}|${next.slowConnection}`;
  if (key !== lastKey) {
    lastKey = key;
    lastSnapshot = next;
  }
  return lastSnapshot;
}

function getServerPolicySnapshot(): InteractionPolicy {
  return DEFAULT_SSR_POLICY;
}

/** React hook exposing the SSR-safe InteractionPolicy, updating live on change. */
export function useInteractionPolicy(): InteractionPolicy {
  return useSyncExternalStore(
    subscribeInteractionPolicy,
    getPolicySnapshot,
    getServerPolicySnapshot,
  );
}

function getServerWakeSnapshot(): WakeState {
  return "asleep";
}

/** React hook exposing the wake-on-interaction state (`"asleep"` during SSR). */
export function useWake(): WakeState {
  return useSyncExternalStore(
    subscribeWake,
    getWakeState,
    getServerWakeSnapshot,
  );
}
