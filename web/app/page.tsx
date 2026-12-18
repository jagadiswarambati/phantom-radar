import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/ThemeProvider";
import {
  LazyMount,
  Magnetic,
  ScrollProgress,
  SplitReveal,
} from "@/components/interact";
import { BarcodeDivider, Sticker } from "@/components/ui";
import { getDataMode } from "@/lib/data";
import { GapCompareAct } from "./(landing)/GapCompareAct";
import { HeroShelfGrid } from "./(landing)/HeroShelfGrid";
import { LandingPaletteTrigger } from "./(landing)/LandingPaletteTrigger";
import {
  ChainGridAct,
  FinalCtaAct,
  MiniTodayListAct,
  ProofAct,
  RupeeMiniCalcAct,
  TimelineAct,
  TypologyAct,
} from "./(landing)/StoryActs";

const SHELL_CONTAINER =
  "mx-auto w-full max-w-[1640px] px-5 sm:px-8 lg:px-12 xl:px-14";

export default function LandingPage() {
  const isSnapshot = getDataMode() === "snapshot";

  return (
    <div className="pr-clip-x flex min-h-[100svh] flex-col bg-[var(--bg-paper)] text-[var(--ink)]">
      <ScrollProgress />

      <header
        style={{ viewTransitionName: "site-header" }}
        className="pr-sticky-shrink sticky top-0 z-30 border-b border-[var(--border-sand)] bg-[var(--bg-surface)]"
      >
        <div
          className={`${SHELL_CONTAINER} flex h-14 items-center justify-between gap-4 sm:h-16`}
        >
          <Link
            href="/"
            aria-label="Phantom Radar home"
            className="shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
          >
            <span className="sm:hidden">
              <Logo variant="compact" />
            </span>
            <span className="hidden sm:inline-flex">
              <Logo variant="full" />
            </span>
          </Link>

          <nav
            aria-label="Landing sections"
            className="hidden items-center gap-6 text-sm font-medium text-[var(--ink-muted)] md:flex lg:gap-8"
          >
            <a
              href="#how-it-works"
              className="hover:text-[var(--ink)] focus-visible:underline"
            >
              How it works
            </a>
            <a
              href="#manager-preview"
              className="hover:text-[var(--ink)] focus-visible:underline"
            >
              Manager view
            </a>
            <a
              href="#evidence"
              className="hover:text-[var(--ink)] focus-visible:underline"
            >
              Evidence
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <LandingPaletteTrigger />
            <ThemeToggle className="px-2.5 sm:px-3 [&>span]:hidden sm:[&>span]:inline" />
            <Link
              href="/login"
              className="hidden min-h-[44px] items-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--bg-paper-warm)] sm:inline-flex"
            >
              Log in
            </Link>
            <Link
              href={isSnapshot ? "/app" : "/login"}
              className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg bg-[var(--tomato)] px-4 text-sm font-semibold text-[var(--tomato-ink)] hover:bg-[var(--tomato-hover)]"
            >
              {isSnapshot ? "Open the demo" : "Open app"}
            </Link>
          </div>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        {/* Act 0: Hero (SSR, readable immediately without JS) */}
        <section
          aria-label="Introduction"
          className={`${SHELL_CONTAINER} flex flex-1 items-center py-10 sm:py-14 lg:min-h-[82svh] lg:py-14`}
        >
          <div className="grid w-full items-center gap-10 lg:grid-cols-12 lg:gap-12 xl:gap-16">
            <div className="min-w-0 space-y-6 lg:col-span-6">
              <div className="flex flex-wrap items-center gap-2">
                <Sticker tone="sunflower">
                  RETAIL RT-01 · TOP-20 DAILY SHELF VERIFICATION
                </Sticker>
              </div>

              <h1 className="font-display text-[clamp(2.2rem,4.4vw,4.25rem)] leading-[1.05] font-extrabold tracking-tight">
                <SplitReveal text="Find the shelves your system thinks are full" />
              </h1>

              <p className="max-w-[50ch] text-base leading-relaxed text-[var(--ink-muted)] sm:text-lg lg:text-[1.125rem]">
                Your ERP says 7 units are sitting on the shelf, so automatic
                reordering never fires. Phantom Radar catches empty bays from
                silent sales up to yesterday and hands store managers one clean
                list of 20 shelves to verify each morning.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <Magnetic strength={4}>
                  <Link
                    href={isSnapshot ? "/app" : "/login"}
                    className="inline-flex min-h-[48px] items-center rounded-lg bg-[var(--tomato)] px-6 py-3 text-base font-semibold text-[var(--tomato-ink)] hover:bg-[var(--tomato-hover)]"
                  >
                    {isSnapshot ? "Open the demo" : "Log in to open workspace"}
                  </Link>
                </Magnetic>
                <a
                  href="#how-it-works"
                  className="inline-flex min-h-[48px] items-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-5 py-3 text-base font-semibold text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
                >
                  See how it works
                </a>
                <Link
                  href="/signup"
                  className="inline-flex min-h-[44px] items-center px-2.5 text-sm font-semibold text-[var(--ink-muted)] underline decoration-[var(--border-sand)] underline-offset-4 hover:text-[var(--ink)] sm:text-base"
                >
                  Invite sign-up
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[var(--border-sand)] pt-5 font-mono text-xs text-[var(--ink-muted)] sm:text-sm">
                <span>Max 20 checks / store-day</span>
                <span>Strict D&minus;1 causality</span>
                <span>Template-only plain-English reasons</span>
              </div>
            </div>

            <div className="min-w-0 lg:col-span-6">
              <HeroShelfGrid />
            </div>
          </div>
        </section>

        <div className={`${SHELL_CONTAINER}`}>
          <BarcodeDivider label="ACT 01" />
        </div>

        {/* Act 1: The gap (compare slider + intent-loaded ECharts preview) */}
        <section
          aria-label="The phantom gap"
          className="bg-[var(--bg-paper-warm)] py-14 lg:py-20"
        >
          <div className={SHELL_CONTAINER}>
            <GapCompareAct />
          </div>
        </section>

        {/* Acts 2 to 8: lazy-mounted within 300px of viewport with reserved heights */}
        <section className={`${SHELL_CONTAINER} py-14 lg:py-20`}>
          <LazyMount
            id="how-it-works"
            testId="landing-act-2"
            minHeight={480}
            placeholderLabel="Act 02 · Six-step causal pipeline loads as you scroll"
          >
            <TimelineAct />
          </LazyMount>
        </section>

        <section className="border-t border-[var(--border-sand)] bg-[var(--bg-paper-warm)] py-14 lg:py-20">
          <div className={SHELL_CONTAINER}>
            <LazyMount
              id="manager-preview"
              testId="landing-act-3"
              minHeight={380}
              placeholderLabel="Act 03 · Today's 20 price-tag preview loads as you scroll"
            >
              <MiniTodayListAct />
            </LazyMount>
          </div>
        </section>

        <section className={`${SHELL_CONTAINER} py-14 lg:py-20`}>
          <LazyMount
            testId="landing-act-4"
            minHeight={290}
            placeholderLabel="Act 04 · Typology cards load as you scroll"
          >
            <TypologyAct />
          </LazyMount>
        </section>

        <section className="border-t border-[var(--border-sand)] bg-[var(--bg-paper-warm)] py-14 lg:py-20">
          <div className={SHELL_CONTAINER}>
            <LazyMount
              testId="landing-act-5"
              minHeight={340}
              placeholderLabel="Act 05 · Chain dot-grid loads as you scroll"
            >
              <ChainGridAct />
            </LazyMount>
          </div>
        </section>

        <section className={`${SHELL_CONTAINER} py-14 lg:py-20`}>
          <LazyMount
            id="evidence"
            testId="landing-act-6"
            minHeight={280}
            placeholderLabel="Act 06 · Measured benchmark proof loads as you scroll"
          >
            <ProofAct />
          </LazyMount>
        </section>

        <section className="border-t border-[var(--border-sand)] bg-[var(--bg-paper-warm)] py-14 lg:py-20">
          <div className={SHELL_CONTAINER}>
            <LazyMount
              testId="landing-act-7"
              minHeight={290}
              placeholderLabel="Act 07 · Rupee calculator loads as you scroll"
            >
              <RupeeMiniCalcAct />
            </LazyMount>
          </div>
        </section>

        <section className={`${SHELL_CONTAINER} py-14 lg:py-16`}>
          <LazyMount
            testId="landing-act-8"
            minHeight={180}
            placeholderLabel="Act 08 · Sign in and demo actions"
          >
            <FinalCtaAct isSnapshot={isSnapshot} />
          </LazyMount>
        </section>
      </main>

      <footer className="border-t border-[var(--border-sand)] bg-[var(--bg-surface)] py-7 text-xs text-[var(--ink-muted)] sm:text-sm">
        <div
          className={`${SHELL_CONTAINER} flex flex-wrap items-center justify-between gap-3`}
        >
          <p className="font-semibold text-[var(--ink)]">
            Built for ZENITH 2026 · Phantom Radar (Retail RT-01)
          </p>
          <p>
            Demo figures and store series come from the synthetic Retail R1 pack
            with public dev labels only.
          </p>
        </div>
      </footer>
    </div>
  );
}
