import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/ThemeProvider";
import {
  LazyMount,
  Magnetic,
  Reveal,
  ScrollProgress,
  SplitReveal,
} from "@/components/interact";
import { BarcodeDivider, Icon, Popover, Sticker } from "@/components/ui";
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
      <Reveal variant="fade">
        <ScrollProgress />
      </Reveal>

      <header
        style={{ viewTransitionName: "site-header" }}
        className="pr-sticky-shrink sticky top-0 z-30 border-b border-[var(--border-sand)] bg-[var(--bg-surface)]"
      >
        <Reveal variant="fade">
          <div
            className={`${SHELL_CONTAINER} flex h-16 items-center justify-between gap-4 sm:h-20`}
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
                className="inline-flex min-h-[44px] items-center hover:text-[var(--ink)] focus-visible:underline"
              >
                How it works
              </a>
              <a
                href="#manager-preview"
                className="inline-flex min-h-[44px] items-center hover:text-[var(--ink)] focus-visible:underline"
              >
                Manager view
              </a>
              <a
                href="#evidence"
                className="inline-flex min-h-[44px] items-center hover:text-[var(--ink)] focus-visible:underline"
              >
                Evidence
              </a>
            </nav>

            <div className="flex items-center gap-2">
              <LandingPaletteTrigger />
              <ThemeToggle className="min-h-[44px] px-3 [&>span]:hidden sm:[&>span]:inline" />
              <Link
                href="/login"
                className="hidden min-h-[44px] items-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--bg-paper-warm)] sm:inline-flex"
              >
                Log in
              </Link>
              <Link
                href={isSnapshot ? "/app" : "/login"}
                className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg bg-[var(--tomato)] px-4 text-sm font-semibold text-[var(--tomato-ink)] hover:bg-[var(--tomato-hover)]"
              >
                {isSnapshot ? "Open the demo" : "Open app"}
              </Link>
              <div className="md:hidden">
                <Popover
                  triggerLabel="Open navigation menu"
                  trigger={<Icon name="menu" size={22} />}
                  triggerClassName="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
                  panelClassName="w-56"
                >
                  <nav
                    aria-label="Mobile landing menu"
                    className="flex flex-col gap-1"
                  >
                    <a
                      href="#how-it-works"
                      className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-semibold hover:bg-[var(--bg-paper-warm)]"
                    >
                      How it works
                    </a>
                    <a
                      href="#manager-preview"
                      className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-semibold hover:bg-[var(--bg-paper-warm)]"
                    >
                      Manager view
                    </a>
                    <a
                      href="#evidence"
                      className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-semibold hover:bg-[var(--bg-paper-warm)]"
                    >
                      Evidence
                    </a>
                    <Link
                      href="/login"
                      className="flex min-h-[44px] items-center rounded-lg border-t border-[var(--border-subtle)] px-3 pt-1 text-sm font-semibold text-[var(--tomato)] hover:bg-[var(--bg-paper-warm)]"
                    >
                      Log in
                    </Link>
                  </nav>
                </Popover>
              </div>
            </div>
          </div>
        </Reveal>
      </header>

      <main className="flex flex-1 flex-col">
        {/* Act 0: Hero (SSR, readable immediately without JS) */}
        <section
          aria-label="Introduction"
          className={`${SHELL_CONTAINER} flex flex-1 items-center py-10 sm:py-14 lg:min-h-[82svh] lg:py-14`}
        >
          <div className="grid w-full items-center gap-10 lg:grid-cols-12 lg:gap-12 xl:gap-16">
            <Reveal
              index={0}
              variant="rise"
              className="min-w-0 space-y-6 lg:col-span-6"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Sticker tone="sunflower">
                  RETAIL R1 · TOP-20 DAILY SHELF VERIFICATION
                </Sticker>
              </div>

              <h1 className="font-display text-[clamp(2.6rem,5vw,5rem)] leading-[1.03] font-extrabold tracking-tight">
                <SplitReveal text="Find the shelves your system thinks are full" />
              </h1>

              <p className="max-w-[50ch] text-lg leading-relaxed text-[var(--ink-muted)] lg:text-xl">
                Your ERP says 7 units are sitting on the shelf, so automatic
                reordering never fires. Phantom Radar catches empty bays from
                silent sales up to yesterday and hands store managers one clean
                list of 20 shelves to verify each morning.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <Magnetic strength={4}>
                  <Link
                    href={isSnapshot ? "/app" : "/login"}
                    className="inline-flex min-h-[60px] items-center rounded-lg bg-[var(--tomato)] px-7 py-3 text-base font-semibold text-[var(--tomato-ink)] hover:bg-[var(--tomato-hover)]"
                  >
                    {isSnapshot ? "Open the demo" : "Log in to open workspace"}
                  </Link>
                </Magnetic>
                <a
                  href="#how-it-works"
                  className="inline-flex min-h-[56px] items-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-6 py-3 text-base font-semibold text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
                >
                  See how it works
                </a>
                <Link
                  href="/signup"
                  className="inline-flex min-h-[44px] items-center px-3 text-sm font-semibold text-[var(--ink-muted)] underline decoration-[var(--border-sand)] underline-offset-4 hover:text-[var(--ink)] sm:text-base"
                >
                  Invite sign-up
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[var(--border-sand)] pt-5 font-mono text-xs text-[var(--ink-muted)] sm:text-sm">
                <span>Max 20 checks / store-day</span>
                <span>Strict D&minus;1 causality</span>
                <span>Template-only plain-English reasons</span>
              </div>
            </Reveal>

            <Reveal index={1} variant="rise" className="min-w-0 lg:col-span-6">
              <HeroShelfGrid />
            </Reveal>
          </div>
        </section>

        <Reveal variant="fade" className={`${SHELL_CONTAINER}`}>
          <BarcodeDivider label="ACT 01" />
        </Reveal>

        {/* Act 1: The gap (compare slider + intent-loaded ECharts preview) */}
        <Reveal
          as="section"
          variant="rise"
          className="bg-[var(--bg-paper-warm)] py-14 lg:py-20"
        >
          <div className={SHELL_CONTAINER}>
            <GapCompareAct />
          </div>
        </Reveal>

        {/* Acts 2 to 8: lazy-mounted when awake + within 300px of viewport */}
        <Reveal as="section" variant="rise" className="py-14 lg:py-20">
          <div className={SHELL_CONTAINER}>
            <LazyMount id="how-it-works" testId="landing-act-2" minHeight={480}>
              <TimelineAct />
            </LazyMount>
          </div>
        </Reveal>

        <Reveal
          as="section"
          variant="rise"
          className="border-t border-[var(--border-sand)] bg-[var(--bg-paper-warm)] py-14 lg:py-20"
        >
          <div className={SHELL_CONTAINER}>
            <LazyMount
              id="manager-preview"
              testId="landing-act-3"
              minHeight={380}
            >
              <MiniTodayListAct />
            </LazyMount>
          </div>
        </Reveal>

        <Reveal as="section" variant="rise" className="py-14 lg:py-20">
          <div className={SHELL_CONTAINER}>
            <LazyMount testId="landing-act-4" minHeight={290}>
              <TypologyAct />
            </LazyMount>
          </div>
        </Reveal>

        <Reveal
          as="section"
          variant="rise"
          className="border-t border-[var(--border-sand)] bg-[var(--bg-paper-warm)] py-14 lg:py-20"
        >
          <div className={SHELL_CONTAINER}>
            <LazyMount testId="landing-act-5" minHeight={340}>
              <ChainGridAct />
            </LazyMount>
          </div>
        </Reveal>

        <Reveal as="section" variant="rise" className="py-14 lg:py-20">
          <div className={SHELL_CONTAINER}>
            <LazyMount id="evidence" testId="landing-act-6" minHeight={280}>
              <ProofAct />
            </LazyMount>
          </div>
        </Reveal>

        <Reveal
          as="section"
          variant="rise"
          className="border-t border-[var(--border-sand)] bg-[var(--bg-paper-warm)] py-14 lg:py-20"
        >
          <div className={SHELL_CONTAINER}>
            <LazyMount testId="landing-act-7" minHeight={290}>
              <RupeeMiniCalcAct />
            </LazyMount>
          </div>
        </Reveal>

        <Reveal as="section" variant="rise" className="py-14 lg:py-16">
          <div className={SHELL_CONTAINER}>
            <LazyMount testId="landing-act-8" minHeight={180}>
              <FinalCtaAct isSnapshot={isSnapshot} />
            </LazyMount>
          </div>
        </Reveal>
      </main>

      <Reveal
        as="footer"
        variant="fade"
        className="border-t border-[var(--border-sand)] bg-[var(--bg-surface)] py-7 text-xs text-[var(--ink-muted)] sm:text-sm"
      >
        <div
          className={`${SHELL_CONTAINER} flex flex-wrap items-center justify-between gap-3`}
        >
          <p className="font-semibold text-[var(--ink)]">
            Built for TalentAP Mega Hackathon 2026 · Phantom Radar (Retail R1)
          </p>
          <p>
            Demo figures and store series come from the synthetic Retail R1 pack
            with public dev labels only.
          </p>
        </div>
      </Reveal>
    </div>
  );
}
