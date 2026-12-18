# Frontend Architecture & Upgrade Path (`Prompt F0 -> Prompt F1 -> Prompts 15–22`)

## 1. Current Folder Layout (`web/`)

- `web/next.config.ts` — Same-origin `/api/:path* -> ${BACKEND_URL}/:path*` rewrite and strict security headers (production CSP without `unsafe-eval`, `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`).
- `web/lib/tokens.ts` & `web/app/globals.css` — Single source of truth for **Light (`#FFF7E8`)** and **Warm Stockroom Dark (`#14171F`)** palettes verified against WCAG AA via `scripts/check_contrast.py`, typography variables (`Bricolage_Grotesque`, `DM_Sans`, `JetBrains_Mono`), and reduced-motion animations.
- `web/lib/theme.ts`, `web/components/ThemeProvider.tsx`, `web/app/layout.tsx` — Cookie-persisted Light / Dark / System selector (`theme` cookie, `SameSite=Lax`, 1-year `max-age`) read server-side in `RootLayout` to render `data-theme` on `<html>` with zero flash and zero inline script (preserving strict CSP).
- `web/lib/data/` — `schemas.ts` (Zod runtime contracts including optional `analytics` schemas), `apiSource.ts` (live FastAPI adapter + CSRF auth client), `snapshotSource.ts` (offline `/demo/snapshot.json` adapter), and `index.ts` (`NEXT_PUBLIC_DATA_SOURCE=api|snapshot` switch).
- `web/lib/csv.ts` & `web/lib/reasonDisplay.ts` — Formula-injection-safe CSV export helper (`escapeCsvCell`, `buildStoresOverviewCsv`) and display-only parser that surfaces trailing `; XX% score` segments as muted `"evidence strength"` tags.
- `web/components/brand/Logo.tsx` & `web/app/icon.svg` — Original retail shelf + phantom bay + radar arc SVG logo mark (compact & full variants) and SVG favicon.
- `web/components/ui/` — Theme-token-backed accessible primitives (`Button`, `Card`, `Badge`, `Banner`, `Spinner`, `EmptyState`, `ErrorState`).
- `web/components/AppShell.tsx` — Responsive navigation (`Today's 20`, `Analytics`, `How it works & Evidence`), mobile horizontal nav strip, `ThemeToggle`, session/role scope indicator, logout action (`api` mode), and `"Demo data"` banner (`snapshot` mode).
- `web/components/SkuChart.tsx` & `web/components/analytics/` — Client-only (`next/dynamic` `ssr: false` + `ResizeObserver` + `dispose`) ECharts views with Light/Dark theme sync, `aria-label`, and expandable `"View data as table"` disclosures.
- `web/app/`:
  - `/` (`page.tsx`) — Full landing page: sticky bar, viewport hero with animated shelf & radar sweep SVG, `"System says: 7 units"` vs `"Shelf shows: 0"`, 6-step timeline, illustrative 2-row manager preview, real benchmark evidence card, and `"Built for ZENITH 2026"` footer.
  - `/login` & `/signup` — Invite-based auth screens calling Prompt 11 endpoints with CSRF custom header.
  - `/app` — Store/date selectors, type count chips, and 20-row shelf table (with mobile cards and sticky desktop rank column).
  - `/app/analytics` & `/app/analytics/[store]` — Store-by-store Analytics (`overview`, sortable CSV-exportable table, ECharts store comparison, store daily drill-down vs units sold, top categories, persistent SKUs, list stability, `dev_labelled`-only hit rate, and Chain-Level Suspects).
  - `/app/sku` — Selected SKU detail view, 60-day ECharts series, plain-English reason, check checklist, dev-only label notice.
  - `/app/about` — 6-step method walkthrough, `/v1/evidence` card, and honest limits.
- `web/tests/` — Vitest unit tests (`tests/unit/data.test.ts`, `tests/unit/f1.test.ts`), committed CI sample snapshot (`tests/fixtures/snapshot.sample.json`), and Playwright E2E suites (`tests/e2e/home.spec.ts`, `tests/e2e/f1.spec.ts` covering 7 viewports × 2 themes).

## 2. Upgrade Path for Later Prompts (Extend, Do Not Recreate)

| Prompt | Target Modules to Extend | Planned Enhancement |
|---|---|---|
| **Prompt 15** | `web/lib/tokens.ts`, `web/app/globals.css`, `web/components/ui/*` | Expand typography scale, retail receipt/label primitives, layout grid & contrast checks without breaking existing prop contracts. |
| **Prompt 15B** | `web/app/login/page.tsx`, `web/app/signup/page.tsx`, `web/lib/data/apiSource.ts` | Add pending access-request submission screen (`/access-request`), password reset confirmation flow, and richer validation UX. |
| **Prompts 16–18** | `web/three/` + `web/app/page.tsx` + `web/components/` | Mount persistent procedural WebGL shelf/store twin inside `page.tsx` hero (replacing the SVG shelf block with Three.js + `prefers-reduced-motion` static fallback) and add store-level 3D twin view while keeping `AppShell` and `DataSource` unchanged. |
| **Prompts 19–20** | `web/app/app/page.tsx`, `web/app/app/sku/page.tsx`, `web/lib/data/` | Extend `DataSource` and UI with Verify-mode mobile cards, persistent verdict submission (`POST /v1/verdicts`), cause-hypothesis breakdown, and recovery tracking charts. |
| **Prompt 21** | `web/app/app/about/page.tsx` + `web/app/app/lab/` | Expand evidence & backtest view with store-format breakdowns, rupee-impact sensitivity table, and calibration plots. |
| **Prompt 22** | `web/app/app/admin/` + `web/lib/data/` | Add admin panel for invite generation, access-request approval/denial, CSV dataset upload preflight, and audit-chain verification status. |
