# Frontend Architecture & Interactive Experience Layer (`Prompt F0 -> Prompt F1 -> Prompt F2`)

## 1. Current Folder Layout (`web/`)

- `web/next.config.ts` — Same-origin `/api/:path* -> ${BACKEND_URL}/:path*` rewrite, `cacheComponents: true`, `partialPrefetching: true`, and strict security headers (production CSP: `script-src 'self' 'unsafe-inline'`, `connect-src 'self'`, `img-src 'self' data: blob:`, `font-src 'self' data:`, no `unsafe-eval`, no remote origins).
- `web/lib/tokens.ts` & `web/app/globals.css` — Single source of truth for **Light (`#FFF7E8`)** and **Warm Stockroom Dark (`#14171F`)** palettes (WCAG AA checked by `scripts/check_contrast.py`), motion tokens (including `linear()` spring), `@media (scripting: enabled)` reveals, `@supports (animation-timeline: scroll())` scroll-driven utilities (`1ms` duration for Firefox, `overflow: clip`), `@starting-style` entries for `<dialog>` / `[popover]` / toasts, CSS anchor positioning with `@supports not` fallbacks, container-query card layouts, view-transition rules (`nav-forward`, `nav-back`, `morph`, pinned sidebar/header), and reduced-motion / `hover: none` overrides.
- `web/lib/interact/` — SSR-safe interaction primitives:
  - `policy.ts` (`canHover`, `prefersReducedMotion`, `saveData`, `slowConnection`, `liteMode`, `shouldIdlePreload`).
  - `intent.ts` (`pointToRectDistance`, `shouldFireIntent`, `loadOnIntent`, singleton rAF-throttled `pointermove` manager with scroll/resize rect cache invalidation and Activity-safe cleanup).
  - `hooks.ts` (`useIntent`, `useInteractionPolicy` backed by `useSyncExternalStore`).
- `web/components/interact/` — `Reveal`, `LazyMount` (`rootMargin="300px 0px"`, reserved height + `content-visibility: auto`), `PointerField` (flat `--px`/`--py` tilt, no radial glows), `Magnetic`, `CountUp` (`sr-only` final value), `ScrollProgress` (`scroll()` timeline + passive scroll fallback), `SplitReveal`, `IntentChartGate` (gates ECharts behind 160 px proximity, focus, touchstart, or viewport entry).
- `web/lib/nav.ts` — Route registry (`NAV_ITEMS`) listing ONLY routes that exist today (`/app`, `/app/analytics`, `/app/impact`, `/app/about`, `/app/architecture`, `/app/sku`), roles, sections, keywords, two-key shortcuts, fuzzy matcher, and `pr_sidebar_collapsed` cookie parser.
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

## 3. How to Add a New Route (for Prompt F2)

1. Create `web/app/app/<route>/page.tsx` (do **not** wrap in `<AppShell>` — `web/app/app/layout.tsx` provides it).
2. Append one entry to `NAV_ITEMS` in `web/lib/nav.ts` with unique `id`, `href`, `icon`, `roles`, `section`, `keywords`, and optional `shortcut` (Unit test `tests/unit/interact-nav.test.ts` fails if `href` lacks a `page.tsx` or `id`/`shortcut` collides).
3. Add a `pathname.startsWith(...)` branch in `resolveActiveNavItem()` inside `web/lib/nav.ts`.
4. Gate any ECharts component with `IntentChartGate` and `loadOnIntent`.
5. Run `make lint-web`, `make typecheck-web`, `make test-web`, `make compliance`, and `make e2e`.
