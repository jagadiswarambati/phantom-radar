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

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const dismiss = useCallback((id: number) => {
    const t = timersRef.current.get(id);
    if (t !== undefined) {
      window.clearTimeout(t);
      timersRef.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (message: string, tone: ToastTone = "info") => {
      const id = nextIdRef.current++;
      setItems((prev) => [...prev.slice(-3), { id, message, tone }]);
      const timer = window.setTimeout(() => {
        dismiss(id);
      }, 4000);
      timersRef.current.set(id, timer);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed right-4 bottom-20 z-50 flex w-[calc(100vw-32px)] max-w-sm flex-col gap-2 lg:bottom-5"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === "error" ? "alert" : "status"}
            className={`pr-toast pointer-events-auto flex items-center justify-between gap-3 rounded-lg border-2 px-3.5 py-2.5 text-sm font-medium shadow-md ${TONE_CLASS[item.tone]}`}
          >
            <span className="min-w-0">{item.message}</span>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              aria-label="Dismiss notification"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
            >
              <Icon name="close" size={14} />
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
