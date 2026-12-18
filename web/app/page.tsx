import Link from "next/link";
import { Card } from "@/components/ui";
import { getDataMode } from "@/lib/data";

export default function LandingPage() {
  const isSnapshot = getDataMode() === "snapshot";

  return (
    <div className="min-h-screen bg-[#FFF7E8] text-[#1B2335]">
      <header className="border-b border-[#E2D2B5] bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <span className="font-display text-lg font-extrabold tracking-tight">
            Phantom Radar
          </span>
          <div className="flex items-center gap-2">
            {isSnapshot ? (
              <Link
                href="/app"
                className="inline-flex min-h-[44px] items-center rounded-lg bg-[#C93320] px-4 py-2 text-sm font-semibold text-white hover:bg-[#AA2818]"
              >
                Open the demo
              </Link>
            ) : null}
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[#1B2335] bg-white px-4 py-2 text-sm font-semibold text-[#1B2335] hover:bg-[#FFF0D6]"
            >
              Log in
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-10">
        <section className="grid gap-8 md:grid-cols-12 md:items-center">
          <div className="space-y-4 md:col-span-7">
            <p className="inline-block rounded-md border border-[#D99B00] bg-[#FFC21F] px-2.5 py-1 font-mono text-xs font-semibold text-[#1B2335]">
              RETAIL R1 · DAILY SHELF AUDIT
            </p>
            <h1 className="font-display text-3xl leading-tight font-extrabold tracking-tight sm:text-4xl">
              Find the shelves your system thinks are full
            </h1>
            <p className="text-base leading-relaxed text-[#4A5568]">
              Your ERP says <strong className="text-[#1B2335]">7 units</strong>{" "}
              of a fast-moving item are sitting on the shelf, so automatic
              reordering stays paused and the storefront shows it in stock. Yet
              those 7 units are gone — lost, damaged, or misplaced — leaving an
              empty facing and days of silent zero sales while the count stays
              frozen.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              {isSnapshot ? (
                <Link
                  href="/app"
                  className="inline-flex min-h-[44px] items-center rounded-lg bg-[#C93320] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#AA2818]"
                >
                  Open the demo
                </Link>
              ) : null}
              <Link
                href="/login"
                className={`inline-flex min-h-[44px] items-center rounded-lg px-5 py-2.5 text-sm font-semibold ${
                  isSnapshot
                    ? "border border-[#1B2335] bg-white text-[#1B2335] hover:bg-[#FFF0D6]"
                    : "bg-[#C93320] text-white hover:bg-[#AA2818]"
                }`}
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="inline-flex min-h-[44px] items-center rounded-lg px-4 py-2.5 text-sm font-semibold text-[#1B2335] underline decoration-[#E2D2B5] underline-offset-4 hover:bg-[#FFF0D6]"
              >
                Have an invite code?
              </Link>
            </div>
          </div>

          <div className="md:col-span-5">
            <Card className="bg-[#FFFDF8]">
              <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[#4A5568]">
                Phantom shelf effect (ERP: 7 units · Shelf: 0)
              </p>
              <div
                aria-label="Illustration of four stocked shelf boxes beside one missing phantom slot"
                className="mt-4 rounded-lg border border-[#E2D2B5] bg-[#FFF7E8] p-4"
              >
                <div className="grid grid-cols-5 items-end gap-2">
                  <div className="flex h-20 flex-col justify-between rounded-md border border-[#1B2335] bg-[#2F9CFF] p-1.5 text-[10px] font-bold text-[#1B2335] shadow-xs">
                    <span>SKU-A</span>
                    <span className="font-mono">8u</span>
                  </div>
                  <div className="flex h-24 flex-col justify-between rounded-md border border-[#1B2335] bg-[#25B26B] p-1.5 text-[10px] font-bold text-[#1B2335] shadow-xs">
                    <span>SKU-B</span>
                    <span className="font-mono">12u</span>
                  </div>

                  {/* Missing phantom slot: solid dotted outline + soft shadow beneath fading box */}
                  <div className="relative h-24">
                    <div className="absolute inset-0 flex flex-col justify-between rounded-md border-2 border-dashed border-[#C93320] bg-[#FFE7E2] p-1.5 text-[10px] font-bold text-[#1B2335]">
                      <span>ERP: 7</span>
                      <span className="font-mono text-[#C93320]">0 sold</span>
                    </div>
                    <div
                      aria-hidden="true"
                      className="phantom-box-animate absolute inset-0 flex flex-col justify-between rounded-md border border-[#1B2335] bg-[#FFC21F] p-1.5 text-[10px] font-bold text-[#1B2335] shadow-md"
                    >
                      <span>7?</span>
                      <span className="font-mono">ghost</span>
                    </div>
                  </div>

                  <div className="flex h-16 flex-col justify-between rounded-md border border-[#1B2335] bg-[#12B5AB] p-1.5 text-[10px] font-bold text-[#1B2335] shadow-xs">
                    <span>SKU-D</span>
                    <span className="font-mono">5u</span>
                  </div>
                  <div className="flex h-20 flex-col justify-between rounded-md border border-[#1B2335] bg-[#FFC21F] p-1.5 text-[10px] font-bold text-[#1B2335] shadow-xs">
                    <span>SKU-E</span>
                    <span className="font-mono">9u</span>
                  </div>
                </div>
                <div className="mt-2 h-2.5 w-full rounded bg-[#1B2335]" />
              </div>
              <p className="mt-3 text-xs text-[#4A5568]">
                Dashed outline stays behind while sales fall silent — ranked for
                morning physical check.
              </p>
            </Card>
          </div>
        </section>

        <section
          aria-label="Core operating guarantees"
          className="grid gap-4 sm:grid-cols-3"
        >
          <Card>
            <p className="font-mono text-xs font-semibold text-[#C93320]">
              01 · FIXED DAILY BUDGET
            </p>
            <h2 className="mt-1 font-display text-lg font-bold">
              20 checks a day
            </h2>
            <p className="mt-1 text-sm text-[#4A5568]">
              Respects the morning verification cap per store, demoting long
              delisted decoys out of the top 20.
            </p>
          </Card>

          <Card>
            <p className="font-mono text-xs font-semibold text-[#12B5AB]">
              02 · STRICT CAUSALITY
            </p>
            <h2 className="mt-1 font-display text-lg font-bold">
              Data up to yesterday
            </h2>
            <p className="mt-1 text-sm text-[#4A5568]">
              Every morning rank uses only history up to D&minus;1, carrying
              stock across feed outages with zero look-ahead.
            </p>
          </Card>

          <Card>
            <p className="font-mono text-xs font-semibold text-[#1B2335]">
              03 · EXPLAINABLE ALERTS
            </p>
            <h2 className="mt-1 font-display text-lg font-bold">
              Every flag has a reason
            </h2>
            <p className="mt-1 text-sm text-[#4A5568]">
              Days silent, frozen on-hand stock, expected rate, and lost units
              built strictly from deterministic templates.
            </p>
          </Card>
        </section>
      </main>
    </div>
  );
}
