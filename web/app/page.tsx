import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { LandingEvidenceCard } from "@/components/LandingEvidenceCard";
import { ThemeToggle } from "@/components/ThemeProvider";
import { Badge, Card } from "@/components/ui";
import { getDataMode } from "@/lib/data";

const PIPELINE_STEPS = [
  {
    step: "01",
    title: "Causal sales & stock up to D-1",
    detail:
      "Reads daily units sold, end-of-day stock, promos, and closures strictly prior to day D, carrying stock across feed outages.",
  },
  {
    step: "02",
    title: "Shrunk expected daily demand",
    detail:
      "Pools thin store-SKU history with peer stores in the same format, weekday factors, promo lift, and Negative Binomial dispersion.",
  },
  {
    step: "03",
    title: "Two-state log-odds suspicion filter",
    detail:
      "Accumulates silence probability only on open, positive-stock days; any sale or genuine zero-stock day resets immediately.",
  },
  {
    step: "04",
    title: "Measured evidence & typology",
    detail:
      "Computes consecutive silent days, frozen on-hand runs, and sibling uplift to distinguish phantoms, misplaced hypotheses, and delists.",
  },
  {
    step: "05",
    title: "Decoy demotion & dev re-ranker",
    detail:
      "Demotes chronic delisted items behind active alerts and ranks with deterministic features trained only on dev stores.",
  },
  {
    step: "06",
    title: "Top-20 morning store check",
    detail:
      "Outputs 20 ranked SKUs per store-day with deterministic plain-English reasons built straight from measured numbers.",
  },
] as const;

const SHELL_CONTAINER =
  "mx-auto w-full max-w-[1640px] px-5 sm:px-8 lg:px-12 xl:px-14";

function HeroShelfSvg() {
  return (
    <div
      aria-label="Retail shelf bay illustration showing stocked SKUs beside one invisible missing phantom slot under radar scan"
      className="relative w-full overflow-hidden rounded-xl border border-[var(--border-sand)] bg-[var(--bg-surface)] p-5 sm:p-6 lg:p-7"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <span className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)] sm:text-sm">
          Bay A-14 · Morning shelf scan
        </span>
        <span className="rounded-md border border-[var(--tomato)] bg-[var(--tomato-soft)] px-3 py-1 font-mono text-xs font-semibold text-[var(--ink)] sm:text-sm">
          No sales for 9 days · system shows 7
        </span>
      </div>

      <div className="relative">
        <svg
          viewBox="0 0 460 220"
          className="h-auto w-full"
          role="img"
          aria-labelledby="hero-shelf-title"
        >
          <title id="hero-shelf-title">
            Shelf diagram comparing physically stocked goods with a missing
            phantom item whose ERP balance stays at 7 units
          </title>

          {/* Subtle warehouse shelf backboard grid */}
          <rect
            x="8"
            y="14"
            width="444"
            height="168"
            rx="8"
            fill="var(--bg-paper)"
            stroke="var(--border-sand)"
            strokeWidth="1.5"
          />

          {/* Shelf price strip & shelf ledge */}
          <rect
            x="16"
            y="158"
            width="428"
            height="16"
            rx="3"
            fill="var(--ink)"
          />
          <rect
            x="24"
            y="163"
            width="62"
            height="6"
            rx="1"
            fill="var(--bg-paper-warm)"
            fillOpacity="0.85"
          />
          <rect
            x="108"
            y="163"
            width="62"
            height="6"
            rx="1"
            fill="var(--bg-paper-warm)"
            fillOpacity="0.85"
          />
          <rect
            x="196"
            y="163"
            width="68"
            height="6"
            rx="1"
            fill="var(--tomato)"
          />
          <rect
            x="288"
            y="163"
            width="62"
            height="6"
            rx="1"
            fill="var(--bg-paper-warm)"
            fillOpacity="0.85"
          />
          <rect
            x="372"
            y="163"
            width="62"
            height="6"
            rx="1"
            fill="var(--bg-paper-warm)"
            fillOpacity="0.85"
          />

          {/* Slot 1: stocked blue pack */}
          <g>
            <rect
              x="24"
              y="72"
              width="62"
              height="86"
              rx="4"
              fill="var(--sky)"
              stroke="var(--ink)"
              strokeWidth="1.75"
            />
            <text
              x="33"
              y="94"
              fill="var(--accent-ink)"
              fontSize="11"
              fontWeight="700"
              fontFamily="monospace"
            >
              SKU-104
            </text>
            <text
              x="33"
              y="144"
              fill="var(--accent-ink)"
              fontSize="11"
              fontWeight="600"
              fontFamily="monospace"
            >
              8 left
            </text>
          </g>

          {/* Slot 2: stocked green pack */}
          <g>
            <rect
              x="108"
              y="58"
              width="62"
              height="100"
              rx="4"
              fill="var(--grass)"
              stroke="var(--ink)"
              strokeWidth="1.75"
            />
            <text
              x="117"
              y="80"
              fill="var(--accent-ink)"
              fontSize="11"
              fontWeight="700"
              fontFamily="monospace"
            >
              SKU-118
            </text>
            <text
              x="117"
              y="144"
              fill="var(--accent-ink)"
              fontSize="11"
              fontWeight="600"
              fontFamily="monospace"
            >
              12 left
            </text>
          </g>

          {/* Slot 3: EMPTY PHANTOM BAY */}
          <g>
            <rect
              x="194"
              y="54"
              width="72"
              height="104"
              rx="4"
              fill="var(--tomato-soft)"
              stroke="var(--tomato)"
              strokeWidth="2.2"
              strokeDasharray="6 4"
            />
            <text
              x="204"
              y="82"
              fill="var(--ink)"
              fontSize="11"
              fontWeight="700"
              fontFamily="monospace"
            >
              ERP: 7u
            </text>
            <text
              x="204"
              y="100"
              fill="var(--tomato)"
              fontSize="11"
              fontWeight="700"
              fontFamily="monospace"
            >
              SHELF: 0
            </text>
            <text
              x="230"
              y="142"
              textAnchor="middle"
              fill="var(--ink-muted)"
              fontSize="10"
              fontFamily="monospace"
            >
              0 sold / 9d
            </text>

            {/* Ghosted dissolving product silhouette */}
            <g className="phantom-box-animate">
              <rect
                x="194"
                y="54"
                width="72"
                height="104"
                rx="4"
                fill="var(--sunflower)"
                fillOpacity="0.92"
                stroke="var(--ink)"
                strokeWidth="1.75"
              />
              <text
                x="205"
                y="84"
                fill="var(--accent-ink)"
                fontSize="11"
                fontWeight="700"
                fontFamily="monospace"
              >
                7? ghost
              </text>
              <text
                x="205"
                y="144"
                fill="var(--accent-ink)"
                fontSize="10"
                fontWeight="700"
                fontFamily="monospace"
              >
                un-ordered
              </text>
            </g>
          </g>

          {/* Slot 4: stocked teal pack */}
          <g>
            <rect
              x="288"
              y="84"
              width="62"
              height="74"
              rx="4"
              fill="var(--teal)"
              stroke="var(--ink)"
              strokeWidth="1.75"
            />
            <text
              x="297"
              y="106"
              fill="var(--accent-ink)"
              fontSize="11"
              fontWeight="700"
              fontFamily="monospace"
            >
              SKU-209
            </text>
            <text
              x="297"
              y="144"
              fill="var(--accent-ink)"
              fontSize="11"
              fontWeight="600"
              fontFamily="monospace"
            >
              5 left
            </text>
          </g>

          {/* Slot 5: stocked sunflower pack */}
          <g>
            <rect
              x="372"
              y="66"
              width="62"
              height="92"
              rx="4"
              fill="var(--sunflower)"
              stroke="var(--ink)"
              strokeWidth="1.75"
            />
            <text
              x="381"
              y="88"
              fill="var(--accent-ink)"
              fontSize="11"
              fontWeight="700"
              fontFamily="monospace"
            >
              SKU-312
            </text>
            <text
              x="381"
              y="144"
              fill="var(--accent-ink)"
              fontSize="11"
              fontWeight="600"
              fontFamily="monospace"
            >
              9 left
            </text>
          </g>

          {/* Radar sweep hairline */}
          <g className="radar-sweep-animate">
            <line
              x1="44"
              y1="22"
              x2="44"
              y2="176"
              stroke="var(--tomato)"
              strokeWidth="2"
              strokeOpacity="0.65"
            />
            <circle cx="44" cy="22" r="4" fill="var(--tomato)" />
          </g>

          {/* Footer legend inside SVG */}
          <text
            x="16"
            y="204"
            fill="var(--ink-muted)"
            fontSize="10.5"
            fontFamily="monospace"
          >
            Replenishment paused while stock &gt; 0 &rarr; ranked #1 daily
          </text>
        </svg>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const isSnapshot = getDataMode() === "snapshot";

  return (
    <div className="flex min-h-[100svh] flex-col bg-[var(--bg-paper)] text-[var(--ink)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border-sand)] bg-[var(--bg-surface)]">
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

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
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
        {/* Hero */}
        <section
          className={`${SHELL_CONTAINER} flex flex-1 items-center py-10 sm:py-14 lg:min-h-[88svh] lg:py-16`}
        >
          <div className="grid w-full items-center gap-10 lg:grid-cols-12 lg:gap-12 xl:gap-16">
            <div className="min-w-0 space-y-6 lg:col-span-6">
              <p className="inline-flex max-w-full flex-wrap items-center gap-2 rounded-md border border-[var(--sunflower-border)] bg-[var(--sunflower)] px-3.5 py-1.5 font-mono text-xs font-semibold text-[var(--accent-ink)] sm:text-sm">
                RETAIL RT-01 · TOP-20 DAILY SHELF VERIFICATION
              </p>

              <h1 className="font-display text-[clamp(2.25rem,4.4vw,4.35rem)] leading-[1.05] font-extrabold tracking-tight">
                Find the shelves your system thinks are full
              </h1>

              <p className="max-w-[50ch] text-base leading-relaxed text-[var(--ink-muted)] sm:text-lg lg:text-[1.1875rem] xl:text-xl">
                Your ERP says 7 units are sitting on the shelf, so automatic
                reordering never fires. Phantom Radar catches empty bays from
                silent sales up to yesterday and hands store managers one clean
                list of 20 shelves to verify each morning.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <Link
                  href={isSnapshot ? "/app" : "/login"}
                  className="inline-flex min-h-[48px] items-center rounded-lg bg-[var(--tomato)] px-6 py-3 text-base font-semibold text-[var(--tomato-ink)] hover:bg-[var(--tomato-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
                >
                  {isSnapshot ? "Open the demo" : "Log in to open workspace"}
                </Link>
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

              <div className="flex flex-wrap items-center gap-x-7 gap-y-2 border-t border-[var(--border-sand)] pt-5 font-mono text-[13px] text-[var(--ink-muted)] sm:text-sm">
                <span>Max 20 checks / store-day</span>
                <span>Strict D&minus;1 causality</span>
                <span>Template-only plain-English reasons</span>
              </div>
            </div>

            <div className="min-w-0 lg:col-span-6">
              <HeroShelfSvg />
            </div>
          </div>
        </section>

        {/* Section 1: Problem in ten seconds */}
        <section
          aria-labelledby="problem-heading"
          className="border-t border-[var(--border-sand)] bg-[var(--bg-paper-warm)] py-14 lg:py-20"
        >
          <div className={`${SHELL_CONTAINER} space-y-6`}>
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--tomato)]">
                THE PROBLEM IN TEN SECONDS
              </p>
              <h2
                id="problem-heading"
                className="mt-1 font-display text-2xl font-extrabold sm:text-3xl"
              >
                When recorded stock freezes above zero, replenishment goes blind
              </h2>
            </div>

            <div className="grid items-stretch gap-4 md:grid-cols-[1fr_auto_1fr]">
              <Card>
                <p className="font-mono text-xs font-semibold uppercase text-[var(--ink-muted)]">
                  Back-office ERP balance
                </p>
                <p className="mt-2 font-display text-2xl font-extrabold text-[var(--ink)]">
                  System says: 7 units
                </p>
                <ul className="mt-3 space-y-1.5 font-mono text-xs text-[var(--ink-muted)]">
                  <li>on_hand_eod = 7 (frozen 9 days)</li>
                  <li>Online storefront: &ldquo;In stock&rdquo;</li>
                  <li>Purchase order queue: 0 triggered</li>
                </ul>
              </Card>

              {/* Barcode pattern divider */}
              <div
                aria-hidden="true"
                className="hidden flex-col items-center justify-center px-2 md:flex"
              >
                <div className="flex h-24 items-stretch gap-1 rounded border border-[var(--border-sand)] bg-[var(--bg-surface)] px-2 py-2">
                  <span className="w-0.5 bg-[var(--ink)]" />
                  <span className="w-1.5 bg-[var(--ink)]" />
                  <span className="w-0.5 bg-[var(--ink)]" />
                  <span className="w-1 bg-[var(--tomato)]" />
                  <span className="w-1.5 bg-[var(--ink)]" />
                  <span className="w-0.5 bg-[var(--ink)]" />
                </div>
                <span className="mt-1 font-mono text-[10px] font-semibold uppercase text-[var(--tomato)]">
                  gap
                </span>
              </div>

              <Card className="border-[var(--tomato)] bg-[var(--tomato-soft)]">
                <p className="font-mono text-xs font-semibold uppercase text-[var(--ink)]">
                  Physical store aisle
                </p>
                <p className="mt-2 font-display text-2xl font-extrabold text-[var(--ink)]">
                  Shelf shows: 0
                </p>
                <ul className="mt-3 space-y-1.5 font-mono text-xs text-[var(--ink)]">
                  <li>Customer walks away empty-handed</li>
                  <li>Units damaged, stolen, or in wrong bay</li>
                  <li>0 units scanned at POS for 9 straight days</li>
                </ul>
              </Card>
            </div>
          </div>
        </section>

        {/* Section 2: Six steps */}
        <section
          id="how-it-works"
          className={`${SHELL_CONTAINER} space-y-6 py-14 lg:py-20`}
        >
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--teal)]">
              CAUSAL ENGINE ARCHITECTURE
            </p>
            <h2 className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">
              Six steps from daily POS rows to a morning top-20 list
            </h2>
          </div>

          <ol className="divide-y divide-[var(--border-sand)] rounded-xl border border-[var(--border-sand)] bg-[var(--bg-surface)]">
            {PIPELINE_STEPS.map((item) => (
              <li
                key={item.step}
                className="grid gap-2 px-5 py-4 sm:grid-cols-12 sm:items-baseline"
              >
                <span className="font-mono text-xs font-bold text-[var(--tomato)] sm:col-span-1">
                  {item.step}
                </span>
                <h3 className="font-display text-base font-bold sm:col-span-4">
                  {item.title}
                </h3>
                <p className="text-sm text-[var(--ink-muted)] sm:col-span-7">
                  {item.detail}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {/* Section 3: What a manager sees */}
        <section
          id="manager-preview"
          className="border-t border-[var(--border-sand)] bg-[var(--bg-paper-warm)] py-14 lg:py-20"
        >
          <div className={`${SHELL_CONTAINER} space-y-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                  WORKBENCH PREVIEW · ILLUSTRATION
                </p>
                <h2 className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">
                  What a manager sees at 7:00 AM
                </h2>
              </div>
              <span className="rounded-md border border-[var(--border-sand)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--ink-muted)]">
                Illustration (sample rows; live numbers load in app)
              </span>
            </div>

            <Card className="overflow-x-auto p-0">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <caption className="sr-only">
                  Illustrative two-row example of Today&apos;s 20 manager table
                </caption>
                <thead>
                  <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] text-xs font-bold uppercase tracking-wide text-[var(--ink)]">
                    <th scope="col" className="px-4 py-3">
                      Rank
                    </th>
                    <th scope="col" className="px-4 py-3">
                      SKU &amp; Product
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Type
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Score
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Plain-English Reason
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-[var(--border-subtle)]">
                    <td className="px-4 py-3 font-mono font-bold text-[var(--ink)]">
                      #1
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold">
                        Saffron Mango Pulp 850g
                      </span>
                      <div className="font-mono text-xs text-[var(--ink-muted)]">
                        SKU-0142 · Pantry
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge kind="phantom" />
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold">91.4%</td>
                    <td className="px-4 py-3">
                      No sales for 9d despite 3.2/d expected (~29 lost units); 7
                      units on hand
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-mono font-bold text-[var(--ink)]">
                      #2
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold">
                        Cold Pressed Mustard Oil 1L
                      </span>
                      <div className="font-mono text-xs text-[var(--ink-muted)]">
                        SKU-0289 · Cooking Oil
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge kind="misplaced" />
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold">74.8%</td>
                    <td className="px-4 py-3">
                      Silent 6d with 5 on hand (~11 lost units); sibling SKU
                      +28% uplift
                    </td>
                  </tr>
                </tbody>
              </table>
            </Card>
          </div>
        </section>

        {/* Section 4: Why you can trust it */}
        <section
          id="evidence"
          className={`${SHELL_CONTAINER} space-y-6 py-14 lg:py-20`}
        >
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--tomato)]">
              AUDIT &amp; REPRODUCIBILITY
            </p>
            <h2 className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">
              Why you can trust the morning ranking
            </h2>
          </div>

          <LandingEvidenceCard />

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <h3 className="font-display text-base font-bold">
                Zero look-ahead leakage
              </h3>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                Automated causality tests perturb every row on or after date T
                and assert that the day-T list stays byte-identical.
              </p>
            </Card>
            <Card>
              <h3 className="font-display text-base font-bold">
                Store-scoped access &amp; honest labels
              </h3>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                Store managers only see stores authorized by their server
                session. Public truth labels exist only for the 13 dev stores.
              </p>
            </Card>
          </div>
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
