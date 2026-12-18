"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/ThemeProvider";
import { Banner, Icon, Stamp } from "@/components/ui";
import { Reveal } from "@/components/interact";
import { useInteractionPolicy } from "@/lib/interact";

const MINI_TILES = [
  {
    id: "a1",
    code: "SKU-104",
    tone: "bg-[var(--sky-soft)] border-[var(--sky)]",
  },
  {
    id: "a2",
    code: "SKU-118",
    tone: "bg-[var(--grass-soft)] border-[var(--grass)]",
  },
  {
    id: "a3",
    code: "SKU-142",
    tone: "bg-[var(--tomato-soft)] border-[var(--tomato)] border-dashed",
    phantom: true,
  },
  {
    id: "a4",
    code: "SKU-209",
    tone: "bg-[var(--teal-soft)] border-[var(--teal)]",
  },
  {
    id: "a5",
    code: "SKU-289",
    tone: "bg-[var(--sunflower-soft)] border-[var(--sunflower-border)]",
  },
  {
    id: "a6",
    code: "SKU-312",
    tone: "bg-[var(--bg-paper)] border-[var(--border-sand)]",
  },
] as const;

export function AuthSplitLayout({
  children,
  isSnapshot = false,
  sideHeading = "Store-scoped access for daily shelf checks",
  sideCaption = "Sessions use HttpOnly cookies with server-derived store scope. Nobody picks their own role or store.",
}: {
  children: ReactNode;
  isSnapshot?: boolean;
  sideHeading?: string;
  sideCaption?: string;
}) {
  const policy = useInteractionPolicy();
  const canHover = policy.canHover && !policy.prefersReducedMotion;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  return (
    <div className="min-h-svh bg-[var(--bg-paper)] text-[var(--ink)]">
      <div className="mx-auto flex min-h-svh max-w-[1440px] flex-col px-4 py-6 sm:px-8 lg:px-10">
        <Reveal
          as="header"
          variant="fade"
          className="mb-6 flex flex-wrap items-center justify-between gap-3"
        >
          <Link href="/" aria-label="Phantom Radar home">
            <Logo variant="full" />
          </Link>
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
            >
              Sign up
            </Link>
          </div>
        </Reveal>

        {/* Short static banner on phones */}
        <div className="mb-4 rounded-xl border border-[var(--border-sand)] bg-[var(--bg-paper-warm)] px-4 py-3 text-xs font-medium text-[var(--ink)] lg:hidden">
          <span className="font-mono font-bold uppercase text-[var(--tomato)]">
            Store-scoped
          </span>{" "}
          · {sideHeading}
        </div>

        <main className="grid flex-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
          {/* Desktop 2D shelf mini-scene */}
          <Reveal
            as="aside"
            index={0}
            variant="rise"
            className="hidden space-y-5 rounded-2xl border-2 border-[var(--ink)] bg-[var(--bg-paper-warm)] p-8 lg:col-span-6 lg:block"
          >
            <div className="flex items-center justify-between gap-2">
              <Stamp tone="sunflower">ILLUSTRATIVE</Stamp>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--ink)]">
                <Icon name="shield" size={20} />
                Argon2id + CSRF + HttpOnly
              </span>
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-3xl font-extrabold leading-tight text-[var(--ink)]">
                {sideHeading}
              </h2>
              <p className="max-w-[46ch] text-sm leading-relaxed text-[var(--ink-muted)]">
                {sideCaption}
              </p>
            </div>

            <div
              onPointerLeave={() => setHoverIdx(null)}
              className="grid grid-cols-3 gap-3 rounded-xl border-2 border-[var(--ink)] bg-[var(--bg-surface)] p-4"
            >
              {MINI_TILES.map((tile, idx) => {
                const lift =
                  canHover && hoverIdx === idx
                    ? "translate3d(0, -5px, 0)"
                    : canHover &&
                        hoverIdx !== null &&
                        Math.abs(hoverIdx - idx) === 1
                      ? "translate3d(0, -2px, 0)"
                      : undefined;
                return (
                  <div
                    key={tile.id}
                    onPointerEnter={() => {
                      if (canHover) {
                        setHoverIdx(idx);
                      }
                    }}
                    style={{ transform: lift }}
                    className={`flex min-h-[76px] flex-col justify-between rounded-lg border-2 p-2.5 transition-transform duration-150 ease-out motion-reduce:transform-none ${tile.tone}`}
                  >
                    <span className="font-mono text-xs font-bold text-[var(--ink)]">
                      {tile.code}
                    </span>
                    <span className="font-mono text-xs font-extrabold text-[var(--ink)]">
                      {"phantom" in tile ? "SHELF: 0" : "IN STOCK"}
                    </span>
                  </div>
                );
              })}
            </div>
          </Reveal>

          {/* Form column */}
          <Reveal
            index={1}
            variant="rise"
            className="mx-auto w-full max-w-md space-y-4 lg:col-span-6"
          >
            {isSnapshot ? (
              <Banner tone="warning">
                <strong>Demo data is active — sign-in is off.</strong>{" "}
                <Link href="/app" className="font-bold underline">
                  Open Today&apos;s 20 directly &rarr;
                </Link>
              </Banner>
            ) : null}
            {children}
          </Reveal>
        </main>
      </div>
    </div>
  );
}
