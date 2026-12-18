# Phantom Radar — Empirical Evidence Log

Every metric reported in this repository is traced directly to a reproducible command and dataset fingerprint.

## Prompt F2 — Product Screens (2D, NO 3D) — 2026-12-19

- **Plan:** [docs/plans/PROMPT-F2.md](./plans/PROMPT-F2.md)
- **Dual production builds:**
  - Snapshot build (`NEXT_PUBLIC_DATA_SOURCE=snapshot NEXT_DIST_DIR=.next`): Next.js `16.5.2` (Turbopack), `26/26` routes compiled cleanly.
  - API build (`NEXT_PUBLIC_DATA_SOURCE=api NEXT_DIST_DIR=.next-api`): Next.js `16.5.2` (Turbopack), `26/26` routes compiled cleanly.
- **Emulated mobile performance (`reports/perf/f2-mobile-perf.json`, `2026-12-18T20:43:03.545Z`):**
  - Tool: Playwright `PerformanceObserver` (`390×844` emulated mobile, production `next start`, snapshot mode).
  - `/app`: `LCP = 56 ms`, `CLS = 0.0049`.
  - `/app/floor`: `LCP = 64 ms`, `CLS = 0.0283`.
  - `/app/verify`: `LCP = 364 ms`, `CLS = 0.0002`.
  - `/app/hq`: `LCP = 368 ms`, `CLS = 0`.
  - *Real-device smoothness unverified until tested on a physical phone.*
- **Accessibility & Dual-Project E2E (`web/tests/e2e/`):**
  - Playwright (`PLAYWRIGHT_WITH_API=1`, ports `3017`/`3018`, local `chromium_headless_shell-1255`): **`21 passed (59.6s)`** — both `chromium` (snapshot read-only + F1/F2/F3/smoke) and `api-mocked` (Zod-validated `/api/v1/**` mocks for `store_manager`, `regional_analyst`, and `admin`).
  - `@axe-core/playwright`: **0 serious or critical violations** across `/app/floor`, `/app/verify`, `/app/hq`, `/app/blind-spots`, `/app/health`, `/app/lab`, and `/app/admin` in both light and dark themes (in addition to F1's `/`, `/login`, `/signup`, `/app`).
- **Design review (`reports/screens/F2/`):**
  - Captured light and dark screenshots at `1440×900` and `390×844` for the F2 product screens (`floor`, `verify`, `hq`, `blind-spots`, `health`, `lab`, `admin`).
  - Visually checked `floor` (desktop light & mobile dark), `verify` (mobile light & mobile dark), `hq` (desktop light), `blind-spots` (desktop dark), `health` (desktop light), `lab` (desktop light), and `admin` (desktop light & desktop dark): bright `#FFF7E8` light and `#14171F` stockroom dark bases, flat retail borders and stickers (`SYNTHETIC`, `ESTIMATE`, `DEMO, NOT SAVED`, `ONLINE`), crisp coral/tomato accent, zero purple/violet/indigo, zero gradients, zero glows, zero glassmorphism, zero emoji.
  - Minor honest observations: `floor` groups ranks 3–20 under `Uncategorized` in `snapshot.sample.json` because the sample fixture omits `category` on those rows (true to data); `floor` aisle label reads `1 reported tiles` (singular/plural polish deferred); `verify` `"Couldn't check"` button wraps cleanly onto 2 lines at `390px` with `>= 44 px` target height.

## Prompt F1 — Interactive Experience Layer (2D, NO 3D) — 2026-12-19

- **ADR:** [docs/adr/0010-frontend-interaction-system.md](./adr/0010-frontend-interaction-system.md)
- **Production build (`NEXT_PUBLIC_DATA_SOURCE=snapshot corepack pnpm --dir web build`):**
  - Next.js `16.5.2` (Turbopack), `cacheComponents: true`, `partialPrefetching: true`, `18/18` routes compiled cleanly (`/`, `/_not-found`, `/access-request`, `/app`, `/app/about`, `/app/analytics`, `/app/analytics/[store]` partial prerender, `/app/architecture`, `/app/impact`, `/app/sku`, `/icon.svg` static, `/login`, `/pending`, `/reset-password`, `/signup`, `/skeleton`).
- **Lazy-loading request proof (`reports/perf/landing-requests.json`):**
  - Tool: Playwright request listener (`next start`, snapshot mode, `1440×900`).
  - Initial landing scripts (before intent/scroll): **17** chunks.
  - After moving pointer toward Command Palette trigger (`160 px`): **18** chunks (+1).
  - After moving pointer toward Signal Chart trigger (`160 px`): **21** chunks (+3, ECharts loaded on intent).
  - Acts 2–8 confirmed `data-lazy-mounted="false"` initially and `"true"` after scrolling near each act.
- **Emulated mobile performance (`reports/perf/f1-mobile-perf.json`):**
  - Tool: Playwright `PerformanceObserver` (`390×844` emulated mobile, production `next start`, snapshot mode).
  - `/`: `LCP = 112 ms`, `CLS = 0`, `roughINP = 0 ms`.
  - `/app`: `LCP = 108 ms`, `CLS = 0.0025`, `roughINP = 0 ms`.
  - *Real-device smoothness unverified until tested on a physical phone.*
- **Accessibility & E2E (`web/tests/e2e/`):**
  - Playwright: `15 passed (42.7s)` against production `next start` (local `chromium_headless_shell-1255`, port `3017`).
  - `@axe-core/playwright`: **0 serious or critical violations** on `/`, `/login`, `/signup`, `/app` in both light and dark themes.
- **Design review (`reports/screens/F1/`):**
  - Captured `landing`, `login`, `signup`, `app`, `app_palette` × `1440x900` / `390x844` × `light` / `dark`.
  - Checked against `RULES.md` §F2: bright warm paper `#FFF7E8` light and `#14171F` stockroom dark bases, flat retail motifs (price tags, stamps, die-cut stickers, barcode dividers), zero purple, zero gradients, zero glows, zero glassmorphism, zero emoji.
  - Bugs caught and fixed during review: `SplitReveal` inline-block word spacing, `LandingPaletteTrigger` mobile visibility + compact landing `ThemeToggle`, closed `<dialog>` UA `display: flex` override, WAI-ARIA `aria-controls` panel IDs on `Tabs`, `label-content-name-mismatch` on `HeroShelfGrid` & `/app` header controls, and dark-mode contrast on `HeroShelfGrid` phantom tile and shelf-edge strip.

## Backtest Run — 2026-12-17T23:53:07Z (`bd9fe52`)

- **Dataset:** `R1 official synthetic pack, dev labels` (`sha256:23f05dbbad1a`, truth `sha256:8ee202a3faa6`)
- **Command:** `uv run python -m cli.backtest --split both`
- **Reports:** `backtest_bd9fe52_23f05dbbad1a.md`, `backtest_bd9fe52_23f05dbbad1a.json`
- **Current Engine Dev `precision@20` [95% cluster CI]:** `0.4327 [0.3905, 0.4738]` (row recall `0.4421`, episode recall `0.2305`, delisted `0.0038`)
- **Official Baseline (`N=7`) `precision@20` [95% CI]:** `0.3965 [0.3527, 0.4399]` (delisted `0.0520`)
- **Holdout (`2026-08-13..2026-09-02`, read #1):** `0.4690 [0.3934, 0.5432]` (delisted `0.0000`)
- **Store-Grouped 5-Fold Pooled OOS `precision@20`:** `0.4344 [0.3923, 0.4753]`

## Learned Re-Ranker Gate (Prompt 9B) — 2026-12-18T00:15:33Z

- **Dataset:** `R1 official synthetic pack, dev labels` (dev stores only, `date <= 2026-09-02`)
- **Command:** `uv run python -m cli.train`
- **Result:** ADOPTED `ranker=learned` (diff=+0.0598 >= max(0.01, half_ci=0.0563)=0.0563 and worst_format_delta=+0.0000 >= -0.01)
- **Held-Out Rules `p@20` [95% CI]:** `0.4466 [0.3949, 0.4975]`
- **Held-Out Learned `p@20` [95% CI]:** `0.5064 [0.4523, 0.5649]` (pool recall `0.9290` @ top 400)

## Rupee-Impact Estimate (Prompt 10) — 2026-12-18T00:25:49Z

- **Dataset:** `R1 official synthetic pack, dev labels` (`sha256:23f05dbbad1a`)
- **Command:** `uv run python -m cli.impact`
- **13 Dev Stores (Measured):** Gross `INR 893,109/yr`, Cost `INR 427,050/yr`, Net `INR 466,059/yr`
- **25-Store Chain (ASSUMPTION similar stores):** Gross `INR 1,717,518/yr`, Cost `INR 821,250/yr`, Net `INR 896,268/yr` (Monte-Carlo p5..p95: `INR -26,391`..`INR 1,135,694`)

## Backtest Run — 2026-12-18T05:01:22Z (`a53d9f1`)

- **Dataset:** `R1 official synthetic pack, dev labels` (`sha256:23f05dbbad1a`, truth `sha256:8ee202a3faa6`)
- **Command:** `uv run python -m cli.backtest --split both`
- **Reports:** `backtest_a53d9f1_23f05dbbad1a.md`, `backtest_a53d9f1_23f05dbbad1a.json`
- **Current Engine Dev `precision@20` [95% cluster CI]:** `0.4327 [0.3905, 0.4738]` (row recall `0.4421`, episode recall `0.2305`, delisted `0.0038`)
- **Official Baseline (`N=7`) `precision@20` [95% CI]:** `0.3965 [0.3527, 0.4399]` (delisted `0.0520`)
- **Holdout (`2026-08-13..2026-09-02`, read #1):** `0.4690 [0.3934, 0.5432]` (delisted `0.0000`)
- **Store-Grouped 5-Fold Pooled OOS `precision@20`:** `0.4344 [0.3923, 0.4753]`

## Backtest Run — 2026-12-18T05:34:19Z (`9e7d4ec`)

- **Dataset:** `R1 official synthetic pack, dev labels` (`sha256:23f05dbbad1a`, truth `sha256:8ee202a3faa6`)
- **Command:** `uv run python -m cli.backtest --split both`
- **Reports:** `backtest_9e7d4ec_23f05dbbad1a.md`, `backtest_9e7d4ec_23f05dbbad1a.json`
- **Current Engine Dev `precision@20` [95% cluster CI]:** `0.4344 [0.3925, 0.4749]` (row recall `0.4438`, episode recall `0.2322`, delisted `0.0029`)
- **Official Baseline (`N=7`) `precision@20` [95% CI]:** `0.3965 [0.3527, 0.4399]` (delisted `0.0520`)
- **Holdout (`2026-08-13..2026-09-02`, read #1):** `0.4712 [0.3947, 0.5456]` (delisted `0.0000`)
- **Store-Grouped 5-Fold Pooled OOS `precision@20`:** `0.4344 [0.3923, 0.4753]`

## Backtest Run — 2026-12-18T06:19:15Z (`5415a8d`)

- **Dataset:** `R1 official synthetic pack, dev labels` (`sha256:23f05dbbad1a`, truth `sha256:8ee202a3faa6`)
- **Command:** `uv run python -m cli.backtest --split both`
- **Reports:** `backtest_5415a8d_23f05dbbad1a.md`, `backtest_5415a8d_23f05dbbad1a.json`
- **Current Engine Dev `precision@20` [95% cluster CI]:** `0.4344 [0.3925, 0.4749]` (row recall `0.4438`, episode recall `0.2322`, delisted `0.0029`)
- **Official Baseline (`N=7`) `precision@20` [95% CI]:** `0.3965 [0.3527, 0.4399]` (delisted `0.0520`)
- **Holdout (`2026-08-13..2026-09-02`, read #1):** `0.4712 [0.3947, 0.5456]` (delisted `0.0000`)
- **Store-Grouped 5-Fold Pooled OOS `precision@20`:** `0.4344 [0.3923, 0.4753]`
