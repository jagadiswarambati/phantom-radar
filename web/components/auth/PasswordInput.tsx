"use client";

import { useState } from "react";
import { Icon } from "@/components/ui";

export function PasswordInput({
  id,
  name,
  value,
  onChange,
  autoComplete,
  disabled = false,
  required = true,
  label = "Password",
  error,
}: {
  id: string;
  name: string;
  value: string;
  onChange: (next: string) => void;
  autoComplete: "current-password" | "new-password";
  disabled?: boolean;
  required?: boolean;
  label?: string;
  error?: string | null;
}) {
  const [shown, setShown] = useState(false);

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-sm font-semibold text-[var(--ink)]"
      >
        {label}
      </label>
      <div className="relative mt-1">
        <input
          id={id}
          name={name}
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          required={required}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="min-h-[44px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] py-2 pr-12 pl-3 text-sm text-[var(--ink)] focus:border-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-60"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => setShown((prev) => !prev)}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          className="absolute top-0 right-0 inline-flex h-[44px] w-11 items-center justify-center rounded-r-lg text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-40"
        >
          <Icon name={shown ? "eyeOff" : "eye"} size={20} />
        </button>
      </div>
      {error ? (
        <p
          id={`${id}-error`}
          className="mt-1 text-xs font-semibold text-[var(--tomato)]"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
