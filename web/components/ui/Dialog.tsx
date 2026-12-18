"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icons";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
  testId?: string;
  hideHeader?: boolean;
}

function hasNativeClosedBy(): boolean {
  return (
    typeof HTMLDialogElement !== "undefined" &&
    "closedBy" in HTMLDialogElement.prototype
  );
}

function useNativeDialog(
  ref: React.RefObject<HTMLDialogElement | null>,
  open: boolean,
  onClose: () => void,
) {
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) {
      return;
    }

    if (open) {
      if (document.activeElement instanceof HTMLElement) {
        prevFocusRef.current = document.activeElement;
      }
      if (hasNativeClosedBy()) {
        dialog.setAttribute("closedby", "any");
      }
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
      const target = prevFocusRef.current;
      prevFocusRef.current = null;
      if (target && target.isConnected) {
        target.focus();
      }
    }
  }, [open, ref]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) {
      return;
    }

    const handleClose = () => {
      onClose();
      const target = prevFocusRef.current;
      prevFocusRef.current = null;
      if (target && target.isConnected) {
        target.focus();
      }
    };

    const handleCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };

    // Fallback backdrop click handler for browsers without dialog `closedby`.
    const handleBackdropClick = (e: MouseEvent) => {
      if (e.target !== dialog) {
        return;
      }
      const rect = dialog.getBoundingClientRect();
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      if (!inside) {
        onClose();
      }
    };

    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("click", handleBackdropClick);
    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("click", handleBackdropClick);
    };
  }, [onClose, ref]);
}

/** Native `<dialog>` modal with focus restoration, Escape close, and backdrop dismiss. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  className = "",
  testId,
  hideHeader = false,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useNativeDialog(ref, open, onClose);

  return (
    <dialog
      ref={ref}
      data-testid={testId}
      aria-label={title}
      className={`pr-dialog m-auto hidden w-[calc(100vw-24px)] max-w-lg rounded-xl p-0 shadow-lg open:block ${className}`}
    >
      {!hideHeader ? (
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-extrabold text-[var(--ink)]">
              {title}
            </h2>
            {description ? (
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      ) : null}
      <div className={hideHeader ? "" : "p-5"}>{children}</div>
    </dialog>
  );
}

/** Native `<dialog>` sheet: bottom sheet on mobile, right drawer or bottom on desktop. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  side = "bottom",
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  side?: "bottom" | "right";
  testId?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useNativeDialog(ref, open, onClose);

  const posClass =
    side === "right"
      ? "ml-auto mr-0 mt-0 mb-0 h-dvh max-h-dvh w-full max-w-md rounded-l-2xl rounded-r-none"
      : "mt-auto mb-0 mx-auto w-full max-w-xl rounded-t-2xl rounded-b-none max-h-[85dvh]";

  return (
    <dialog
      ref={ref}
      data-testid={testId}
      aria-label={title}
      className={`pr-sheet hidden flex-col p-0 shadow-lg open:flex ${posClass}`}
    >
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
        <h2 className="font-display text-base font-extrabold text-[var(--ink)]">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title}`}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
        >
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {children}
      </div>
    </dialog>
  );
}
