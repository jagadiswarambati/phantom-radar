"use client";

import { useEffect } from "react";
import { attachWakeListeners } from "@/lib/interact";

/**
 * Mounted once inside the root layout `<body>`. Attaches wake listeners on
 * mount (idempotent) and cleans them up on unmount.
 */
export function WakeGate() {
  useEffect(() => {
    return attachWakeListeners(window);
  }, []);
  return null;
}
