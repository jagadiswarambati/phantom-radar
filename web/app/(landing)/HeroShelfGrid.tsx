"use client";

import { useRef, useState } from "react";
import { useInteractionPolicy } from "@/lib/interact";
import { Stamp } from "@/components/ui";

interface ShelfTile {
  id: string;
  sku: string;
  qty: string;
  tone: "sky" | "grass" | "teal" | "sunflower" | "phantom" | "paper";
  phantom?: boolean;
}

const SHELF_TILES: ReadonlyArray<ShelfTile> = [
  { id: "t1", sku: "SKU-104", qty: "8u", tone: "sky" },
  { id: "t2", sku: "SKU-112", qty: "11u", tone: "paper" },
  { id: "t3", sku: "SKU-118", qty: "12u", tone: "grass" },
  { id: "t4", sku: "SKU-124", qty: "6u", tone: "teal" },
  { id: "t5", sku: "SKU-142", qty: "ERP 7u", tone: "phantom", phantom: true },
  { id: "t6", sku: "SKU-160", qty: "9u", tone: "sunflower" },
  { id: "t7", sku: "SKU-188", qty: "14u", tone: "paper" },
  { id: "t8", sku: "SKU-201", qty: "5u", tone: "sky" },
  { id: "t9", sku: "SKU-209", qty: "7u", tone: "teal" },
  { id: "t10", sku: "SKU-214", qty: "10u", tone: "grass" },
  { id: "t11", sku: "SKU-289", qty: "5u", tone: "sunflower" },
  { id: "t12", sku: "SKU-312", qty: "9u", tone: "paper" },
];

const TONE_CLASSES: Record<ShelfTile["tone"], string> = {
  sky: "bg-[var(--sky-soft)] border-[var(--sky)] text-[var(--ink)]",
  grass: "bg-[var(--grass-soft)] border-[var(--grass)] text-[var(--ink)]",
  teal: "bg-[var(--teal-soft)] border-[var(--teal)] text-[var(--ink)]",
  sunflower:
    "bg-[var(--sunflower-soft)] border-[var(--sunflower-border)] text-[var(--ink)]",
  paper: "bg-[var(--bg-paper)] border-[var(--border-sand)] text-[var(--ink)]",
  phantom:
    "bg-[var(--tomato-soft)] border-[var(--tomato)] border-dashed text-[var(--ink)]",
};

/**
 * Act 0 Hero: Reactive 2D CSS-grid shelf.
 * Nearby tiles lift when hovering with a fine pointer; the phantom tile
 * dissolves into a dotted outline via a flat colour wipe (keyboard & touch toggleable).
 */
export function HeroShelfGrid() {
  const policy = useInteractionPolicy();
  const canHover = policy.canHover && !policy.prefersReducedMotion;
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [revealedPhantom, setRevealedPhantom] = useState<boolean>(false);
  const gridRef = useRef<HTMLDivElement>(null);

  const cols = 4;

  function getLiftStyle(idx: number): React.CSSProperties | undefined {
    if (!canHover || hoveredIdx === null) {
      return undefined;
    }
    const r1 = Math.floor(idx / cols);
    const c1 = idx % cols;
    const r2 = Math.floor(hoveredIdx / cols);
    const c2 = hoveredIdx % cols;
    const dist = Math.hypot(r1 - r2, c1 - c2);
    if (dist > 1.5) {
      return undefined;
    }
    const lift = dist === 0 ? -8 : dist <= 1.05 ? -4 : -2;
    return {
      transform: `translate3d(0, ${lift}px, 0)`,
    };
  }

  return (
    <div
      className="rounded-2xl border-2 border-[var(--ink)] bg-[var(--bg-surface)] p-4 sm:p-5"
      aria-label="Interactive 2D retail shelf grid highlighting a phantom stock-out tile"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-bold uppercase tracking-wide text-[var(--ink)]">
            Bay A-14
          </span>
          <Stamp tone="sunflower">ILLUSTRATIVE</Stamp>
        </div>
        <button
          type="button"
          onClick={() => setRevealedPhantom((prev) => !prev)}
          aria-pressed={revealedPhantom}
          className="inline-flex min-h-[36px] items-center rounded-md border border-[var(--tomato)] bg-[var(--tomato-soft)] px-2.5 py-1 font-mono text-[11px] font-bold text-[var(--ink)] transition-colors hover:bg-[var(--tomato)] hover:text-[var(--tomato-ink)]"
        >
          {revealedPhantom ? "Show ERP view" : "Reveal empty bay"}
        </button>
      </div>

      <div
        ref={gridRef}
        onPointerLeave={() => setHoveredIdx(null)}
        className="grid grid-cols-4 gap-2 sm:gap-2.5"
      >
        {SHELF_TILES.map((tile, idx) => {
          const isPhantom = Boolean(tile.phantom);
          const isDissolved =
            isPhantom && (revealedPhantom || (canHover && hoveredIdx === idx));
          return (
            <button
              key={tile.id}
              type="button"
              onPointerEnter={() => {
                if (canHover) {
                  setHoveredIdx(idx);
                }
              }}
              onFocus={() => {
                if (isPhantom) {
                  setRevealedPhantom(true);
                }
              }}
              onClick={() => {
                if (isPhantom) {
                  setRevealedPhantom((prev) => !prev);
                }
              }}
              style={getLiftStyle(idx)}
              aria-pressed={isPhantom ? revealedPhantom : undefined}
              className={`relative flex min-h-[76px] flex-col justify-between overflow-hidden rounded-lg border-2 p-2 text-left transition-transform duration-150 ease-out motion-reduce:transform-none sm:min-h-[88px] sm:p-2.5 ${
                TONE_CLASSES[tile.tone]
              } ${
                isPhantom && isDissolved
                  ? "border-dashed bg-[var(--bg-paper)]"
                  : ""
              }`}
            >
              {/* Flat colour wipe overlay for phantom tile */}
              {isPhantom ? (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 bg-[var(--sunflower)] transition-transform duration-300 ease-out motion-reduce:transition-none ${
                    isDissolved ? "-translate-y-full" : "translate-y-0"
                  }`}
                />
              ) : null}

              <span
                className={`relative z-10 font-mono text-[10px] font-bold sm:text-[11px] ${
                  isPhantom && !isDissolved
                    ? "text-[var(--accent-ink)]"
                    : "text-[var(--ink)]"
                }`}
              >
                {tile.sku}{" "}
              </span>
              <span
                className={`relative z-10 font-mono text-xs font-extrabold sm:text-sm ${
                  isPhantom
                    ? isDissolved
                      ? "text-[var(--tomato)]"
                      : "text-[var(--accent-ink)]"
                    : "text-[var(--ink)]"
                }`}
              >
                {isPhantom ? (isDissolved ? "SHELF: 0" : "ERP: 7u") : tile.qty}
              </span>
              {isPhantom ? (
                <span className="sr-only">
                  {" "}
                  — System says 7 units, Shelf shows 0. Toggle reveal.
                </span>
              ) : (
                <span className="sr-only"> on shelf</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Shelf-edge price strip */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border-2 border-[var(--ink)] bg-[var(--bg-paper-warm)] px-3 py-2 font-mono text-xs font-semibold text-[var(--ink)]">
        <span>System says 7 units. Shelf shows 0.</span>
        <span className="font-bold text-[var(--tomato)]">
          0 sold / 9d · ILLUSTRATIVE
        </span>
      </div>
    </div>
  );
}
