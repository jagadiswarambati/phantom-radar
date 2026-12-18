# Frontend Architecture & Upgrade Path (`Prompt F0 -> Prompts 15–22`)

## 1. Current Folder Layout (`web/`)

- `web/next.config.ts` — Same-origin `/api/:path* -> ${BACKEND_URL}/:path*` rewrite and strict security headers (CSP without `unsafe-eval`, `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`).
- `web/lib/tokens.ts` & `web/app/globals.css` — Single source of truth for the bright `#FFF7E8` paper palette, WCAG AA contrast tokens (`tomato: #C93320`, `sunflower: #FFC21F`, `grass: #25B26B`, `sky: #2F9CFF`, `teal: #12B5AB`), font CSS variables, and reduced-motion keyframes.
- `web/lib/data/` — `schemas.ts` (Zod runtime contracts), `apiSource.ts` (live FastAPI adapter + CSRF auth client), `snapshotSource.ts` (offline `/demo/snapshot.json` adapter), and `index.ts` (`NEXT_PUBLIC_DATA_SOURCE=api|snapshot` switch).
- `web/components/ui/` — Reusable accessible primitives (`Button`, `Card`, `Badge`, `Banner`, `Spinner`, `EmptyState`, `ErrorState`).
- `web/components/AppShell.tsx` — Header, session/role scope indicator, logout action (`api` mode), and `"Demo data"` banner (`snapshot` mode).
- `web/components/SkuChart.tsx` — Client-side ECharts time-series chart (`units_sold` bars, `on_hand_eod` line, `usual_rate_28d` baseline, silent-run shading, promo dots).
- `web/app/`:
  - `/` (`page.tsx`) — Problem pitch, CSS phantom-shelf illustration, 3 fact tiles, auth/demo actions.
  - `/login` & `/signup` — Invite-based auth screens calling Prompt 11 endpoints with CSRF custom header.
  - `/app` — Store/date selectors, type count chips, and 20-row shelf table.
  - `/app/sku` — Selected SKU detail view, ECharts time series, plain-English reason, check checklist, dev-only label notice.
  - `/app/about` — 6-step method walkthrough, `/v1/evidence` card, and honest limits.
- `web/tests/` — Vitest unit tests (`tests/unit/data.test.ts`), committed CI sample snapshot (`tests/fixtures/snapshot.sample.json`), and Playwright smoke E2E (`tests/e2e/home.spec.ts`).

## 2. Upgrade Path for Later Prompts (Extend, Do Not Recreate)

| Prompt | Target Modules to Extend | Planned Enhancement |
|---|---|---|
| **Prompt 15** | `web/lib/tokens.ts`, `web/app/globals.css`, `web/components/ui/*` | Expand typography scale, retail receipt/label primitives, layout grid & `pnpm contrast` integration without breaking existing prop contracts. |
| **Prompt 15B** | `web/app/login/page.tsx`, `web/app/signup/page.tsx`, `web/lib/data/apiSource.ts` | Add pending access-request submission screen (`/access-request`), password reset confirmation flow, and richer validation UX. |
| **Prompts 16–18** | `web/three/` + `web/app/page.tsx` + `web/components/` | Mount persistent procedural WebGL shelf/store twin inside `page.tsx` hero (replacing the CSS shelf block with Three.js + `prefers-reduced-motion` static fallback) and add store-level 3D twin view while keeping `AppShell` and `DataSource` unchanged. |
| **Prompts 19–20** | `web/app/app/page.tsx`, `web/app/app/sku/page.tsx`, `web/lib/data/` | Extend `DataSource` and UI with Verify-mode mobile cards, persistent verdict submission (`POST /v1/verdicts`), cause-hypothesis breakdown, and recovery tracking charts. |
| **Prompt 21** | `web/app/app/about/page.tsx` + `web/app/app/lab/` | Expand evidence & backtest view with store-format breakdowns, rupee-impact sensitivity table, and calibration plots. |
| **Prompt 22** | `web/app/app/admin/` + `web/lib/data/` | Add admin panel for invite generation, access-request approval/denial, CSV dataset upload preflight, and audit-chain verification status. |
