"use client";

import { Dialog, Kbd } from "@/components/ui";

const SHORTCUTS: ReadonlyArray<{ keys: string[]; label: string }> = [
  { keys: ["Ctrl/⌘", "K"], label: "Open command palette" },
  { keys: ["/"], label: "Open command palette" },
  { keys: ["?"], label: "Show keyboard shortcuts" },
  { keys: ["g", "t"], label: "Go to Today's 20" },
  { keys: ["g", "a"], label: "Go to Analytics" },
  { keys: ["g", "i"], label: "Go to Impact (₹)" },
  { keys: ["g", "e"], label: "Go to How it works & Evidence" },
  { keys: ["g", "r"], label: "Go to Architecture" },
  { keys: ["Esc"], label: "Close active dialog or sheet" },
];

export function ShortcutsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Keyboard shortcuts"
      description="Two-key go-to shortcuts never fire while typing in inputs or selects."
      testId="shortcuts-dialog"
    >
      <ul className="divide-y divide-[var(--border-subtle)]">
        {SHORTCUTS.map((row) => (
          <li
            key={row.label + row.keys.join("")}
            className="flex items-center justify-between gap-4 py-2.5 text-sm"
          >
            <span className="text-[var(--ink)]">{row.label}</span>
            <span className="flex shrink-0 items-center gap-1">
              {row.keys.map((k, idx) => (
                <span
                  key={`${k}-${idx}`}
                  className="inline-flex items-center gap-1"
                >
                  {idx > 0 ? (
                    <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                      then
                    </span>
                  ) : null}
                  <Kbd>{k}</Kbd>
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
