"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Icon } from "./Icons";

export type ToastTone = "info" | "success" | "warning" | "error";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  remainingMs: number | null;
  startedAt: number | null;
  paused: boolean;
}

interface ToastContextValue {
  push: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue>({
  push: () => {},
});

const TONE_CLASS: Record<ToastTone, string> = {
  info: "border-[var(--sky)] bg-[var(--bg-surface)] text-[var(--ink)]",
  success: "border-[var(--grass)] bg-[var(--grass-soft)] text-[var(--ink)]",
  warning:
    "border-[var(--sunflower-border)] bg-[var(--sunflower-soft)] text-[var(--ink)]",
  error: "border-[var(--tomato)] bg-[var(--tomato-soft)] text-[var(--ink)]",
};

function computeDurationMs(message: string, tone: ToastTone): number | null {
  // Error toasts stay until manually dismissed so users never miss a failure.
  if (tone === "error") {
    return null;
  }
  const scaled = 3500 + message.length * 45;
  return Math.max(4000, Math.min(10000, scaled));
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, number>>(new Map());

  const clearTimer = useCallback((id: number) => {
    const t = timersRef.current.get(id);
    if (t !== undefined) {
      window.clearTimeout(t);
      timersRef.current.delete(id);
    }
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      clearTimer(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimer],
  );

  const scheduleDismiss = useCallback(
    (id: number, ms: number) => {
      clearTimer(id);
      const timer = window.setTimeout(() => dismiss(id), ms);
      timersRef.current.set(id, timer);
    },
    [clearTimer, dismiss],
  );

  const push = useCallback(
    (message: string, tone: ToastTone = "info") => {
      const id = nextIdRef.current++;
      const duration = computeDurationMs(message, tone);
      const now = Date.now();
      setItems((prev) => [
        ...prev.slice(-3),
        {
          id,
          message,
          tone,
          remainingMs: duration,
          startedAt: duration !== null ? now : null,
          paused: false,
        },
      ]);
      if (duration !== null) {
        scheduleDismiss(id, duration);
      }
    },
    [scheduleDismiss],
  );

  const pauseToast = useCallback(
    (id: number) => {
      clearTimer(id);
      const now = Date.now();
      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== id || item.paused || item.remainingMs === null) {
            return item;
          }
          const elapsed = item.startedAt !== null ? now - item.startedAt : 0;
          return {
            ...item,
            paused: true,
            remainingMs: Math.max(1000, item.remainingMs - elapsed),
            startedAt: null,
          };
        }),
      );
    },
    [clearTimer],
  );

  const resumeToast = useCallback(
    (id: number) => {
      const now = Date.now();
      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== id || !item.paused || item.remainingMs === null) {
            return item;
          }
          scheduleDismiss(id, item.remainingMs);
          return { ...item, paused: false, startedAt: now };
        }),
      );
    },
    [scheduleDismiss],
  );

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        data-wake-exempt="true"
        className="pointer-events-none fixed right-4 bottom-20 z-50 flex w-[calc(100vw-32px)] max-w-md flex-col gap-2 lg:bottom-5"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === "error" ? "alert" : "status"}
            onMouseEnter={() => pauseToast(item.id)}
            onMouseLeave={() => resumeToast(item.id)}
            onFocus={() => pauseToast(item.id)}
            onBlur={() => resumeToast(item.id)}
            className={`pr-toast pointer-events-auto flex items-center justify-between gap-3 rounded-lg border-2 px-4 py-3 text-sm font-medium shadow-md ${TONE_CLASS[item.tone]}`}
          >
            <span className="min-w-0 leading-snug">{item.message}</span>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              aria-label="Dismiss notification"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
            >
              <Icon name="close" size={20} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
