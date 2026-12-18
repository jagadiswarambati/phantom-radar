# Phantom Radar Web (`web/`)

Next.js App Router frontend for **Phantom Radar** (Daily Shelf Verification, Retail R1).

## Environment Variables

- `NEXT_PUBLIC_DATA_SOURCE`: `"snapshot"` (static synthetic fixture demo) or `"api"` (live FastAPI backend via `/api` rewrite).
- `BACKEND_URL`: Target origin for same-origin `/api/:path*` rewrites (defaults to `http://localhost:8000`).
- `NEXT_DIST_DIR`: Optional build output directory (`".next"` default; `".next-api"` for the mocked API E2E build).

## Local Development

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm dev --port 3000
```

## Phase Gate Commands

Run these from the repo root (or with `cd web` for the `pnpm` commands):

1. `make lint-web` (`pnpm lint && pnpm exec prettier --check .`)
2. `make typecheck-web` (`pnpm exec next typegen && pnpm exec tsc --noEmit`)
3. `make test-web` (`pnpm test`)
4. `make e2e` (builds both `.next` snapshot and `.next-api` api bundles, then runs Playwright)
5. `cd web && pnpm audit --audit-level high --prod`

_(On Windows without GNU `make`, execute the underlying `pnpm` commands directly from `web/`.)_

## Wake-on-Interaction Gate

First paint ships `<html data-wake="asleep">`, hiding top-level page containers via CSS opacity (`pointer-events: none`) while leaving the page background visible and keeping all DOM nodes accessible. The first trusted pointer move (`>= 6 px` cumulative travel), wheel, touch, pointerdown, real scroll (`>= 2 px` after `400 ms`), keydown, or focusin wakes the UI (`data-wake="awake"`) and triggers staggered section reveals via a single shared `IntersectionObserver`. Reduced motion keeps the gate with opacity-only `120 ms` transitions; `<noscript>` and `@media print` force all content visible.

## Comfort Sizing Rules

- Body text `>= 16 px`; metadata, badges, stamps, stickers, tooltips, toasts, and chart labels `>= 14 px` (enforced via `@theme` overrides in `app/globals.css`).
- Form inputs (`input`, `select`, `textarea`) render at `>= 16 px` to prevent iOS zoom-on-focus.
- Interactive targets are `>= 44 × 44 px` (`>= 48 px` under `pointer: coarse`); primary buttons default to `52 px` (`md`), hero CTAs to `60 px` (`lg`).
- A Vitest source-scan guard fails on `text-[<n>px]` (`n < 14`), `min-h-[<n>px]` (`n < 44`), and bare `focus:outline-none`.
