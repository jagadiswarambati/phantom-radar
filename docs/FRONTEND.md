# Frontend Architecture & Interactive Experience Layer (`Prompt F0 -> Prompt F1 -> Prompt F2`)

## 1. Current Folder Layout (`web/`)

- `web/next.config.ts` — Same-origin `/api/:path* -> ${BACKEND_URL}/:path*` rewrite, `cacheComponents: true`, `partialPrefetching: true`, and strict security headers (production CSP: `script-src 'self' 'unsafe-inline'`, `connect-src 'self'`, `img-src 'self' data: blob:`, `font-src 'self' data:`, no `unsafe-eval`, no remote origins).
- `web/lib/tokens.ts` & `web/app/globals.css` — Single source of truth for **Light (`#FFF7E8`)** and **Warm Stockroom Dark (`#14171F`)** palettes (WCAG AA checked by `scripts/check_contrast.py`), motion tokens (including `linear()` spring), `@media (scripting: enabled)` reveals, `@supports (animation-timeline: scroll())` scroll-driven utilities (`1ms` duration for Firefox, `overflow: clip`), `@starting-style` entries for `<dialog>` / `[popover]` / toasts, CSS anchor positioning with `@supports not` fallbacks, container-query card layouts, view-transition rules (`nav-forward`, `nav-back`, `morph`, pinned sidebar/header), and reduced-motion / `hover: none` overrides.
- `web/lib/interact/` — SSR-safe interaction primitives:
  - `policy.ts` (`canHover`, `prefersReducedMotion`, `saveData`, `slowConnection`, `liteMode`, `shouldIdlePreload`).
  - `intent.ts` (`pointToRectDistance`, `shouldFireIntent`, `loadOnIntent`, singleton rAF-throttled `pointermove` manager with scroll/resize rect cache invalidation and Activity-safe cleanup).
  - `hooks.ts` (`useIntent`, `useInteractionPolicy` backed by `useSyncExternalStore`).
- `web/components/interact/` — `Reveal`, `LazyMount` (`rootMargin="300px 0px"`, reserved height + `content-visibility: auto`), `PointerField` (flat `--px`/`--py` tilt, no radial glows), `Magnetic`, `CountUp` (`sr-only` final value), `ScrollProgress` (`scroll()` timeline + passive scroll fallback), `SplitReveal`, `IntentChartGate` (gates ECharts behind 160 px proximity, focus, touchstart, or viewport entry).
- `web/lib/nav.ts` — Route registry (`NAV_ITEMS`) listing all implemented workspace routes (`/app`, `/app/floor`, `/app/verify`, `/app/analytics`, `/app/health`, `/app/impact`, `/app/hq`, `/app/blind-spots`, `/app/lab`, `/app/admin`, `/app/about`, `/app/architecture`, `/app/sku`), exact server roles (`store_manager`, `regional_analyst`, `hq_planner`, `admin`), sections, keywords, two-key `g <key>` shortcuts, fuzzy matcher, and `pr_sidebar_collapsed` cookie parser.
- `web/lib/request.ts` & `web/lib/offlineQueue.ts` — Request helper (`AbortController`, in-flight deduplication, short SWR memory cache) and thin IndexedDB offline verdict queue (stores verdict payloads only — zero tokens or cookies — with idempotency keys, exponential backoff, double-tap dedup, and `auth_paused` state so queued verdicts survive session expiry and re-send after login).
- `web/lib/data/f2Schemas.ts`, `f2Client.ts`, `mode.ts` — Zod schemas derived verbatim from `docs/openapi.json` plus dual `api` (CSRF `X-Requested-With`, `credentials: "include"`, XHR upload progress) and `snapshot` (in-memory demo state labelled `DEMO, NOT SAVED`, zero network writes) clients.
- `web/components/auth/RoleGuard.tsx` — Client RBAC guard reading `/v1/auth/me` in `api` mode with a designed "no access" state (server remains the real enforcer).
- `web/components/sku/SkuDrawer.tsx`, `web/components/insights/StoreHealthView.tsx`, `web/components/admin/DatasetsPanel.tsx` — Lazy SKU drawer (`Sheet` + lazy `SkuChart` + verdict buttons + Fix Card), Store Health weekly digest view, and Admin dataset XHR uploader with run polling/cancel/version compare.
- `web/components/ui/` — Theme-token-backed primitives (`Button`, `Card`, `Badge`, `Banner`, `Spinner`, `EmptyState`, `ErrorState`) plus `Icons.tsx` (original single-stroke inline SVG set, zero remote icon fonts/emoji), `RetailPrimitives.tsx` (`PriceTag`, `Stamp`, `Sticker`, `Tape`, `BarcodeDivider`, `Kbd`), `Dialog` & `Sheet` (native `<dialog>`, `closedby` feature detection + backdrop fallback), `Popover` & `Tooltip` (native popover + anchor positioning), `Tabs` (arrow keys + `idPrefix` for valid `aria-controls`), `SegmentedControl`, `Switch`, `ToastProvider` (`aria-live`), and layout skeletons.
- `web/app/app/layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx` — Shared persistent `/app` segment layout hosting `AppShell` (server-read `pr_sidebar_collapsed` cookie inside `<Suspense>`). Per-page `<AppShell>` wrappers have been removed. `RouteTransition` wraps page leaves in React 19.3 `<ViewTransition>` and moves focus to the page `<h1>` on client navigation.
- `web/components/AppShell.tsx` & `web/components/shell/` — Persistent collapsible sidebar with moving tomato active indicator, sticky top bar (breadcrumbs, searchable store switcher popover, prev/next date stepper with arrow keys, palette trigger, `?` shortcuts trigger), mobile bottom tab bar (4 primary items + native `More` sheet, safe-area padding, `>= 44 px` targets), lazy-loaded `CommandPalette`, and `ShortcutsDialog`.
- `web/app/page.tsx` & `web/app/(landing)/` — Server-first 9-act 2D scroll-story landing page (Hero 2D reactive shelf grid, Before/After compare slider + intent-loaded ECharts preview, 6-step scroll-driven timeline, snapshot-backed `PriceTag` preview, 3 typology flip cards, 25-store dot grid, `LandingEvidenceCard` with `CountUp`, `impactData.ts` mini calculator, CTA footer). Zero 3D/WebGL.
- `web/app/login`, `/signup`, `/access-request`, `/pending`, `/reset-password` — Split auth layout (`AuthSplitLayout`) with interactive 2D shelf mini-scene (static banner on phones), `PasswordInput` show/hide toggle, invite vs access-request tabs on `/signup`, URL-fragment token scrubbing via `history.replaceState` on `/reset-password`, double-submit protection, and snapshot-mode disabled forms with clear banner.

## 2. Loading Policy Table

| Resource | Loads When |
|---|---|
| Above-the-fold HTML & CSS | Immediately (SSR, readable without JS) |
| Landing Acts 2–8 | Within `300 px` of viewport (`IntersectionObserver`, reserved `minHeight`) |
| ECharts & chart wrappers | First of: pointer within `160 px`, keyboard focus, `touchstart`, or placeholder entering viewport (`IntentChartGate`) |
| Command palette | First of: `Ctrl/Cmd+K`, `/`, pointer within `160 px` of trigger, or idle after `4 s` (skipped on `Save-Data` / `2g`/`3g`) |
| Route JS & data | Next.js `<Link>` prefetch with `partialPrefetching` |
| Auth forms | Client interactive in `api` mode; disabled with demo banner in `snapshot` mode |

## 3. Final Route Map & Screen Inventory (Prompt F2)

| Route | Roles | Endpoints Used (`/api/v1/...`) | Lazy / Deferred Parts |
|---|---|---|---|
| `/` | Public | `GET /evidence` (optional snapshot) | Acts 2–8 (`LazyMount`, `300 px`), `LandingChartPreview` (`IntentChartGate`), `CommandPalette` |
| `/login`, `/signup`, `/access-request`, `/pending`, `/reset-password` | Public | `/auth/login`, `/auth/signup`, `/auth/access-request`, `/auth/reset-password` | Disabled banner in `snapshot` mode; fragment token scrubbed via `history.replaceState` |
| `/app` | All app roles | `/stores`, `/dates`, `/lists`, `/stores/{id}/daily-list`, `/stores/{id}/daily-list/export.csv` | `SkuDrawer` + `SkuChart` on open/intent; series prefetch on row hover/focus |
| `/app/floor` | All app roles | `/stores`, `/stores/{id}/daily-list`, `/insights/blind-spots` | `LazyMount` per aisle wall, `SkuDrawer` on click/Enter, roving `tabIndex` |
| `/app/verify` | All app roles | `/stores/{id}/daily-list`, `POST /stores/{id}/verdicts`, `POST /stores/{id}/verdicts/{vid}/undo` | IndexedDB offline queue (`web/lib/offlineQueue.ts`), Activity-safe resume |
| `/app/analytics` & `/app/analytics/[store]` | All app roles | `/analytics/overview`, `/analytics/store`, `/analytics/chain` | ECharts behind `IntentChartGate` |
| `/app/health` & `/app/health/[store]` | All app roles | `/insights/stores/{id}/health` | Print stylesheet + CSV export |
| `/app/impact` | All app roles | `GET /impact`, `POST /impact/recalculate` (debounced + aborted) | Lazy sensitivity chart; local fallback in `snapshot` mode |
| `/app/hq` | `regional_analyst`, `hq_planner`, `admin` | `/insights/systemic-queue` | Read-only expandable rows + print stylesheet |
| `/app/blind-spots` | `regional_analyst`, `hq_planner`, `admin` | `/insights/blind-spots` | Coverage heat grid, CSV export, print stylesheet |
| `/app/lab` | `regional_analyst`, `hq_planner`, `admin` | `/model-lab/summary` | Always-visible provenance badge, Official vs Product policy toggle |
| `/app/admin` | `admin` | `/admin/{users,invites,access-requests,ingest-runs,config-versions,audit,data-health,health,jobs,run-detect-now}`, `/datasets`, `/runs/{id}` | Tabs, XHR multipart upload progress, run polling with backoff, confirm dialogs |
| `/app/sku` | All app roles | `/series`, `/lists` | `SkuChart` behind `IntentChartGate` |
| `/app/about`, `/app/architecture` | All app roles | `/evidence` (static/snapshot fallback) | Diagram/chart lazy gates |

### Offline Queue Design (`web/lib/offlineQueue.ts`)

- Backed by IndexedDB (`phantom_radar_verdict_queue`, object store `verdicts`, falls back to in-memory map in SSR/node).
- Stores **verdict payloads only** (`store_id`, `sku_id`, `verdict_date`, `reason_code`, `previous_on_hand`, optional `new_on_hand`/notes, `idempotency_key`) — never tokens, cookies, or credentials.
- Pure state machine (`createIdempotencyKey`, `computeRetryBackoffMs`, `isDuplicateQueuedVerdict`, `enqueueVerdict`, `flushVerdictQueue`): prevents double-tap duplicates within `5 s`, caps exponential backoff at `60 s`, and transitions HTTP `401`/`403` failures to `auth_paused` so queued verdicts survive session expiry and flush after sign-in.

### Dual-Build Playwright E2E (`web/playwright.config.ts`)

- `web/next.config.ts` supports `distDir: process.env.NEXT_DIST_DIR ?? ".next"`.
- `make e2e` builds both `.next` (`NEXT_PUBLIC_DATA_SOURCE=snapshot`) and `.next-api` (`NEXT_PUBLIC_DATA_SOURCE=api`), then runs Playwright with `PLAYWRIGHT_WITH_API=1` against two local production servers: the snapshot project (`chromium`) and the Zod-validated mocked API project (`api-mocked`).
- `.next-api` is listed in `web/.gitignore`, `web/.prettierignore`, and `web/eslint.config.mjs`.

### Known OpenAPI / Backend Gaps (Honest UI States)

| Screen | Gap | UI Behaviour |
|---|---|---|
| `/app/floor` | No endpoint returns every stocked SKU in a store | Shows API-reported suspects & blind spots plus an honest `+N not flagged` tile |
| `/app/hq` | No status-mutation endpoint on `/v1/insights/systemic-queue` | Read-only expandable queue (no fake triage buttons) |
| `/app/lab` | `/v1/model-lab/summary` does not include reliability/calibration curve points | Omits fabricated curve and notes calibration data unavailable |
| `/app/admin` | No invite-revocation endpoint in `docs/openapi.json` (only list + create) | Notes invite revocation is not available from the API |

## 4. How to Add a New Route

1. Create `web/app/app/<route>/page.tsx` (do **not** wrap in `<AppShell>` — `web/app/app/layout.tsx` provides it).
2. Append one entry to `NAV_ITEMS` in `web/lib/nav.ts` with unique `id`, `href`, `icon`, `roles`, `section`, `keywords`, and optional `shortcut` (Unit test `tests/unit/interact-nav.test.ts` fails if `href` lacks a `page.tsx` or `id`/`shortcut` collides).
3. Wrap restricted routes in `<RoleGuard allowedRoles={...}>`.
4. Gate any ECharts component with `IntentChartGate` and `loadOnIntent`.
5. Run `make lint-web`, `make typecheck-web`, `make test-web`, `make compliance`, and `make e2e`.
