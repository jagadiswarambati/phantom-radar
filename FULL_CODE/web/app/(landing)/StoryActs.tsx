"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Reveal } from "@/components/interact";
import {
  Badge,
  Card,
  Kbd,
  PriceTag,
  SegmentedControl,
  Stamp,
} from "@/components/ui";
import {
  IMPACT_PROVENANCE,
  BASE_ASSUMPTIONS,
  BASE_DATA_INPUTS,
  computeScenarioImpact,
} from "@/lib/impactData";
import { createDataSource, type ListItem } from "@/lib/data";
import { formatReasonDisplay } from "@/lib/reasonDisplay";
import { LandingEvidenceCard } from "@/components/LandingEvidenceCard";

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
      "Accumulates silence evidence only on open, positive-stock days; any sale or genuine zero-stock day resets immediately.",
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

/** Act 2: Six-step timeline with scroll-driven connector line (`view()` timeline). */
export function TimelineAct() {
  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
          ACT 02 · HOW IT FINDS IT
        </p>
        <h2 className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">
          Six steps from daily POS rows to a morning top-20 list
        </h2>
      </div>

      <div className="relative pl-8 sm:pl-10">
        <div
          aria-hidden="true"
          className="absolute top-2 bottom-2 left-3 w-[3px] rounded-full bg-[var(--border-sand)]"
        />
        <div
          aria-hidden="true"
          className="pr-timeline-progress absolute top-2 bottom-2 left-3 w-[3px] origin-top rounded-full bg-[var(--tomato)]"
        />
        <ol className="space-y-3">
          {PIPELINE_STEPS.map((item, idx) => (
            <li key={item.step}>
              <Reveal index={idx} variant="rise">
                <div className="rounded-xl border border-[var(--border-sand)] bg-[var(--bg-surface)] px-5 py-4">
                  <div className="grid gap-2 sm:grid-cols-12 sm:items-baseline">
                    <span className="font-mono text-xs font-bold text-[var(--tomato)] sm:col-span-1">
                      {item.step}
                    </span>
                    <h3 className="font-display text-base font-bold sm:col-span-4">
                      {item.title}
                    </h3>
                    <p className="text-sm text-[var(--ink-muted)] sm:col-span-7">
                      {item.detail}
                    </p>
                  </div>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** Act 3: Interactive mini list of PriceTag rows from snapshot data (labelled SYNTHETIC). */
export function MiniTodayListAct() {
  const [filter, setFilter] = useState<
    "all" | "phantom" | "misplaced" | "delisted"
  >("all");
  const [rows, setRows] = useState<ListItem[]>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const ds = createDataSource();
        const storesRes = await ds.getStores();
        const firstStore = storesRes.stores[0]?.store_id;
        if (!firstStore) {
          return;
        }
        const datesRes = await ds.getDates(firstStore);
        const firstDate = datesRes.dates[0];
        if (!firstDate) {
          return;
        }
        const listRes = await ds.getList(firstStore, firstDate);
        if (active) {
          setRows(listRes.items.slice(0, 6));
        }
      } catch {
        // Fallback rows remain empty if API requires login.
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const fallbackRows: ListItem[] = [
    {
      rank: 1,
      sku_id: "SKU-0142",
      sku_name: "Saffron Mango Pulp 850g",
      category: "Pantry",
      predicted_type: "phantom",
      confidence: 0.914,
      reason: "No sales for 7d despite 3.2/d expected; 7 units on hand",
      known_label: null,
    },
    {
      rank: 2,
      sku_id: "SKU-0289",
      sku_name: "Cold Pressed Mustard Oil 1L",
      category: "Cooking Oil",
      predicted_type: "misplaced",
      confidence: 0.748,
      reason: "Silent 6d with 5 on hand; sibling SKU +28% uplift",
      known_label: null,
    },
    {
      rank: 3,
      sku_id: "SKU-0411",
      sku_name: "Whole Wheat Atta 5kg",
      category: "Staples",
      predicted_type: "phantom",
      confidence: 0.692,
      reason: "Silent 5d with 4 frozen on hand despite 2.4/d expected",
      known_label: null,
    },
    {
      rank: 4,
      sku_id: "SKU-0703",
      sku_name: "Festive Gift Tin (seasonal)",
      category: "Seasonal",
      predicted_type: "delisted",
      confidence: 0.214,
      reason: "Demoted: chronic zero-sale pattern across peer stores",
      known_label: null,
    },
  ];

  const sourceRows = rows.length > 0 ? rows : fallbackRows;
  const visible = sourceRows.filter((r) =>
    filter === "all" ? true : (r.predicted_type || "").toLowerCase() === filter,
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            ACT 03 · TODAY&apos;S 20
          </p>
          <h2 className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">
            What a manager sees at 7:00 AM
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Stamp tone="teal">
            {rows.length > 0 ? "SYNTHETIC" : "ILLUSTRATIVE"}
          </Stamp>
          <SegmentedControl
            ariaLabel="Filter preview rows by type"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All" },
              { value: "phantom", label: "Phantom" },
              { value: "misplaced", label: "Misplaced" },
              { value: "delisted", label: "Delisted" },
            ]}
          />
        </div>
      </div>

      <div className="space-y-2.5">
        {visible.length === 0 ? (
          <Card className="border-dashed text-center text-sm text-[var(--ink-muted)]">
            No preview rows match this type in the current sample.
          </Card>
        ) : (
          visible.map((row) => {
            const { mainText } = formatReasonDisplay(row.reason);
            return (
              <PriceTag
                key={row.sku_id}
                rank={`#${row.rank}`}
                meta={
                  <>
                    <Badge kind={row.predicted_type || "unclassified"} />
                    <span className="font-bold text-[var(--ink)]">
                      score {(row.confidence * 100).toFixed(1)}%
                    </span>
                  </>
                }
              >
                <div className="font-display text-sm font-bold text-[var(--ink)]">
                  {row.sku_name}
                </div>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  {row.sku_id}
                  {row.category ? ` · ${row.category}` : ""} — {mainText}
                </p>
              </PriceTag>
            );
          })
        )}
      </div>
      <p className="font-mono text-xs text-[var(--ink-muted)]">
        Score is a ranking suspicion score (not a calibrated probability without
        calibration evidence).
      </p>
    </div>
  );
}

const TYPOLOGY_CARDS = [
  {
    id: "phantom",
    label: "Phantom stock-out",
    tone: "tomato" as const,
    front: "Empty shelf while ERP reports positive units.",
    back: "Caused by theft, damage, or receiving errors. Sibling SKUs stay flat; zero POS scans while system stock stays frozen above zero. Highest priority check.",
  },
  {
    id: "misplaced",
    label: "Misplaced (hypothesis)",
    tone: "sunflower" as const,
    front: "Units may be sitting in the back room or wrong bay.",
    back: "Inferred without shelf cameras or RFID (hypothesis only). Look for sibling-SKU sales uplift and brief sudden silence. Associate checks backroom before adjusting ERP.",
  },
  {
    id: "delisted",
    label: "Delisted decoy",
    tone: "delisted" as const,
    front: "Chronic non-seller that wastes morning walk time.",
    back: "Naive silence rules waste up to 5%+ of the top 20 on delisted decoys. Phantom Radar demotes them behind active alerts so store teams stay focused.",
  },
] as const;

/** Act 4: Three interactive flip cards explaining phantom, misplaced, and delisted decoys. */
export function TypologyAct() {
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});

  return (
    <div className="space-y-5">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
          ACT 04 · NOT EVERY SILENCE IS A PHANTOM
        </p>
        <h2 className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">
          Three silences, three different store actions
        </h2>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {TYPOLOGY_CARDS.map((card) => {
          const isFlipped = Boolean(flipped[card.id]);
          return (
            <div
              key={card.id}
              data-flipped={isFlipped ? "true" : "false"}
              className="pr-flip-card"
            >
              <div className="pr-flip-inner">
                <div
                  aria-hidden={isFlipped}
                  inert={isFlipped ? true : undefined}
                  className="pr-flip-face pr-flip-front flex flex-col justify-between gap-4 rounded-xl border-2 border-[var(--ink)] bg-[var(--bg-surface)] p-5"
                >
                  <div className="space-y-2">
                    <Stamp tone={card.tone}>{card.id}</Stamp>
                    <h3 className="font-display text-lg font-extrabold text-[var(--ink)]">
                      {card.label}
                    </h3>
                    <p className="text-sm text-[var(--ink-muted)]">
                      {card.front}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-expanded={isFlipped}
                    onClick={() =>
                      setFlipped((prev) => ({ ...prev, [card.id]: true }))
                    }
                    className="inline-flex min-h-[44px] w-fit items-center font-mono text-xs font-semibold text-[var(--tomato)] underline underline-offset-4"
                  >
                    Click / press Enter to flip &rarr;
                  </button>
                </div>

                <div
                  aria-hidden={!isFlipped}
                  inert={!isFlipped ? true : undefined}
                  className="pr-flip-face pr-flip-back flex flex-col justify-between gap-4 rounded-xl border-2 border-[var(--ink)] bg-[var(--bg-paper-warm)] p-5"
                >
                  <div className="space-y-2">
                    <Stamp tone={card.tone}>how to act</Stamp>
                    <p className="text-sm leading-relaxed text-[var(--ink)]">
                      {card.back}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-expanded={isFlipped}
                    onClick={() =>
                      setFlipped((prev) => ({ ...prev, [card.id]: false }))
                    }
                    className="inline-flex min-h-[44px] w-fit items-center font-mono text-xs font-semibold text-[var(--ink)] underline underline-offset-4"
                  >
                    Flip back &larr;
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Act 5: 25-store dot grid illustrating local vs chain-wide systemic routing to HQ. */
export function ChainGridAct() {
  const [mode, setMode] = useState<"local" | "chain">("local");
  const [activeDot, setActiveDot] = useState<number>(4);

  const dots = Array.from({ length: 25 }, (_, i) => {
    const id = `S${String(i + 1).padStart(3, "0")}`;
    const isLit =
      mode === "chain" ? i % 2 === 0 || i === activeDot : i === activeDot;
    return { i, id, isLit };
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            ACT 05 · ONE STORE OR THE WHOLE CHAIN
          </p>
          <h2 className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">
            Local shelf fixes stay in-store. Chain silences route to HQ.
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Stamp tone="sunflower">ILLUSTRATIVE</Stamp>
          <SegmentedControl
            ariaLabel="Toggle local vs chain silence pattern"
            value={mode}
            onChange={setMode}
            options={[
              { value: "local", label: "Single store" },
              { value: "chain", label: "Chain-wide (HQ)" },
            ]}
          />
        </div>
      </div>

      <Card className="grid gap-6 md:grid-cols-12 md:items-center">
        <div className="grid grid-cols-5 gap-2.5 md:col-span-6">
          {dots.map((dot) => (
            <button
              key={dot.id}
              type="button"
              onPointerEnter={() => setActiveDot(dot.i)}
              onFocus={() => setActiveDot(dot.i)}
              onClick={() => setActiveDot(dot.i)}
              aria-label={`Store ${dot.id} ${dot.isLit ? "flagged" : "normal"}`}
              className={`flex min-h-[44px] items-center justify-center rounded-lg border-2 font-mono text-xs font-bold transition-colors ${
                dot.isLit
                  ? mode === "chain"
                    ? "border-[var(--ink)] bg-[var(--sunflower)] text-[var(--accent-ink)]"
                    : "border-[var(--tomato)] bg-[var(--tomato)] text-[var(--tomato-ink)]"
                  : "border-[var(--border-sand)] bg-[var(--bg-paper)] text-[var(--ink-muted)] hover:border-[var(--ink)]"
              }`}
            >
              {dot.id}
            </button>
          ))}
        </div>

        <div className="space-y-2 md:col-span-6">
          <Stamp tone={mode === "chain" ? "sunflower" : "tomato"}>
            {mode === "chain"
              ? "Routed to HQ replenishment"
              : "Routed to store manager"}
          </Stamp>
          <h3 className="font-display text-xl font-extrabold text-[var(--ink)]">
            {mode === "chain"
              ? "13+ stores silent on the same SKU"
              : `Isolated silence at S${String(activeDot + 1).padStart(3, "0")}`}
          </h3>
          <p className="text-sm leading-relaxed text-[var(--ink-muted)]">
            {mode === "chain"
              ? "When half the chain goes quiet together on a single SKU, it signals a supplier shortage, recall, or ERP feed fault — not 13 separate empty shelves. HQ resolves it once instead of burning 13 store checks."
              : "When only one store stops selling while peer stores move normally, it belongs on that store manager's morning 20-item shelf check."}
          </p>
        </div>
      </Card>
    </div>
  );
}

/** Act 6: Proof backed directly by LandingEvidenceCard (no hard-coded fake claims). */
export function ProofAct() {
  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--tomato)]">
          ACT 06 · PROOF
        </p>
        <h2 className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">
          Measured on public dev labels, synthetic pack
        </h2>
      </div>

      <LandingEvidenceCard />

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h3 className="font-display text-base font-bold">
            Zero look-ahead leakage
          </h3>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Automated causality tests perturb every row on or after date T and
            assert that the day-T list stays byte-identical.
          </p>
        </Card>
        <Card>
          <h3 className="font-display text-base font-bold">
            Store-scoped access &amp; honest labels
          </h3>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Store managers only see stores authorized by their server session.
            Public truth labels exist only for the 13 dev stores.
          </p>
        </Card>
      </div>
    </div>
  );
}

/** Act 7: Small rupee-impact calculator reusing `web/lib/impactData.ts`. */
export function RupeeMiniCalcAct() {
  const [recoveryRate, setRecoveryRate] = useState(
    BASE_ASSUMPTIONS.recoveryRate,
  );
  const [minutesPerCheck, setMinutesPerCheck] = useState(
    BASE_ASSUMPTIONS.minutesPerCheck,
  );

  const summary = useMemo(
    () =>
      computeScenarioImpact(
        BASE_DATA_INPUTS,
        { recoveryRate, minutesPerCheck },
        {
          nStores: IMPACT_PROVENANCE.totalStores,
          applySimilarityScale: true,
          scopeLabel: "25 stores (estimate)",
        },
      ),
    [minutesPerCheck, recoveryRate],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            ACT 07 · RUPEES
          </p>
          <h2 className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">
            Estimate net annual margin recovered
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <Stamp tone="sunflower">ASSUMPTION</Stamp>
          <Stamp tone="teal">ESTIMATE</Stamp>
        </div>
      </div>

      <Card className="grid gap-6 md:grid-cols-12 md:items-center">
        <div className="space-y-4 md:col-span-7">
          <label className="block space-y-1">
            <span className="flex items-center justify-between text-sm font-semibold">
              <span>Verified shelf recovery rate (ASSUMPTION)</span>
              <span className="font-mono">
                {Math.round(recoveryRate * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={0.5}
              max={0.9}
              step={0.05}
              value={recoveryRate}
              onChange={(e) => setRecoveryRate(Number(e.target.value))}
              className="w-full accent-[var(--tomato)]"
            />
          </label>

          <label className="block space-y-1">
            <span className="flex items-center justify-between text-sm font-semibold">
              <span>Minutes per shelf check (ASSUMPTION)</span>
              <span className="font-mono">
                {minutesPerCheck.toFixed(1)} min
              </span>
            </span>
            <input
              type="range"
              min={1.0}
              max={3.0}
              step={0.25}
              value={minutesPerCheck}
              onChange={(e) => setMinutesPerCheck(Number(e.target.value))}
              className="w-full accent-[var(--tomato)]"
            />
          </label>

          <p className="text-xs text-[var(--ink-muted)]">
            Uses out-of-sample CV precision@20 (
            {IMPACT_PROVENANCE.impactPrecisionAt20}) on 13 dev stores scaled to
            25 stores. Excludes loose fresh produce, milk, and bread.
          </p>
        </div>

        <div className="space-y-2 rounded-xl border-2 border-[var(--ink)] bg-[var(--bg-paper-warm)] p-5 md:col-span-5">
          <p className="font-mono text-xs font-bold uppercase text-[var(--ink-muted)]">
            25-store annual net · ESTIMATE
          </p>
          <p className="font-display text-3xl font-extrabold text-[var(--ink)] tabular-nums">
            INR {Math.round(summary.netRecoveredInr).toLocaleString("en-IN")}
          </p>
          <p className="font-mono text-xs text-[var(--ink-muted)]">
            ROI multiple: {summary.roiMultiple.toFixed(2)}x · Checks/yr:{" "}
            {summary.totalChecks.toLocaleString("en-IN")}
          </p>
          <Link
            href="/app/impact"
            className="mt-2 inline-flex min-h-[44px] items-center font-mono text-xs font-bold text-[var(--tomato)] underline underline-offset-4"
          >
            Open full sensitivity &amp; Monte Carlo model &rarr;
          </Link>
        </div>
      </Card>
    </div>
  );
}

/** Act 8: Final CTA band. */
export function FinalCtaAct({ isSnapshot }: { isSnapshot: boolean }) {
  return (
    <Card className="border-2 border-[var(--ink)] bg-[var(--sunflower-soft)] p-6 sm:p-10">
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div className="max-w-xl space-y-2">
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--ink)]">
            ACT 08 · READY FOR 7:00 AM
          </p>
          <h2 className="font-display text-2xl font-extrabold text-[var(--ink)] sm:text-3xl">
            Walk 20 shelves that actually need checking
          </h2>
          <p className="text-sm text-[var(--ink)]">
            Press <Kbd>Ctrl K</Kbd> inside the workspace to jump between stores,
            dates, analytics, and rupee arithmetic.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={isSnapshot ? "/app" : "/login"}
            className="inline-flex min-h-[48px] items-center rounded-lg bg-[var(--tomato)] px-6 text-sm font-bold text-[var(--tomato-ink)] hover:bg-[var(--tomato-hover)]"
          >
            {isSnapshot ? "View demo workspace" : "Sign in"}
          </Link>
          <Link
            href="/app/about"
            className="inline-flex min-h-[48px] items-center rounded-lg border-2 border-[var(--ink)] bg-[var(--bg-surface)] px-5 text-sm font-bold text-[var(--ink)] hover:bg-[var(--bg-paper)]"
          >
            How it works
          </Link>
        </div>
      </div>
    </Card>
  );
}
