# Prompt History — Phantom Radar (`ZE26R21` / `RT01`)

Ordered summary of the prompts and instructions used to design, build, refine, and package Phantom Radar. (The raw 270 KB transcript dump was moved to the git-ignored `delete/PROMPT.md` during repository cleanup.)

## 1. Repository Foundation, Governance & Specs (Prompts 1–3)
- **Objective:** Establish repo layout (`server/`, `web/`, `scripts/`, `docs/`, `data/samples/`), `RULES.md`, `CI.md`, `Makefile`, strict GitHub Actions workflows (pinned SHAs, `permissions: contents: read`, `ci-green` gate), compliance scanners (`check_forbidden_constructs.py`, `check_repo_hygiene.py`, `check_ci.py`, `scan_secrets.py`, `check_contrast.py`), and `docs/openapi.json`.
- **Outcome:** Reproducible Python (`uv`) + Next.js (`pnpm`) toolchain with automated security, hygiene, and contrast verification.

## 2. Backend Security, Auth, Data Contract & Migrations (Prompts 4–6)
- **Objective:** Build FastAPI app with Argon2id passwords, SHA-256 hashed opaque `HttpOnly` session cookies (`pr_session`), sliding/absolute timeouts, deny-by-default `ROUTE_POLICIES`, mandatory `Scope` isolation in SQLAlchemy repositories, CSRF header + Origin validation, hash-chained audit logging, Alembic migrations, and DuckDB Parquet history reads.
- **Outcome:** Complete multi-role (`store_manager`, `regional_analyst`, `hq_planner`, `admin`) API with security and integration test coverage.

## 3. Pure Detection Engine & Evaluation Harness (Prompts 7–9B)
- **Objective:** Build strictly causal (`<= D - 1`), pure, deterministic engine modules in `server/engine/`: hierarchical shrinkage demand (`demand.py`), two-state HMM log-odds suspicion filter (`filter.py`), evidence extraction (`features.py`), typology classification (`typology.py`), plain-English template reasons (`reasons.py`), top-20 budget optimiser with delisted decoy demotion (`optimise.py`), and gated LightGBM + Platt calibrator (`learned.py`). Add offline backtest, store-grouped 5-fold CV, and `verify_asof.py` truncation proofs.
- **Outcome:** Verified jump from `0.3965` official baseline (`N=7`) to `0.5064` out-of-sample 5-fold store-grouped CV `precision@20` (and `0.5872` dev window export), dropping delisted decoys from `5.20%` to `0.03%`. Generated official `submission/R1_predictions.csv` (14,000 rows: 25 stores × 28 days × 20).

## 4. Operational Pillars & Rupee-Impact Arithmetic (Prompts 10–14)
- **Objective:** Implement P1 systemic router (`systemic.py`), P2 onset window & ranked cause hypotheses (`onset.py`, `causes.py`), P3 detectability & blind-spot cadence (`detectability.py`), P4/P5 fix closure & `>= 5`-fix recovery gating (`closure.py`), assumption-tagged rupee-impact calculator with 5,000-draw Monte Carlo bands (`impact.py`), dataset upload & versioned re-runs, and structured logging/health counters.
- **Outcome:** End-to-end operational APIs (`/v1/insights/*`, `/v1/impact*`, `/v1/datasets`, `/v1/runs/*`, `/v1/admin/*`, `/v1/model-lab/summary`) documented in `docs/openapi.json` and `docs/EVIDENCE.md`.

## 5. Frontend Interactive Experience Layer — Prompt F1 (2D, NO 3D)
- **Objective:** Replace minimal UI with a bright, flat, retail-native 2D interactive experience (`#FFF7E8` light / `#14171F` warm stockroom dark, zero purple/gradients/glows/glassmorphism/emoji, zero 3D/WebGL/GSAP/Lenis enforced by build check). Build SSR-safe interaction policy & intent-loading primitives (`web/lib/interact/*`, `web/components/interact/*`), shared persistent `/app` layout with React 19.3 `<ViewTransition>`, command palette (`Ctrl+K`/`/`), mobile bottom tabs, 9-act scroll-story landing page, and split auth screens (`/login`, `/signup`, `/access-request`, `/pending`, `/reset-password`).
- **Outcome:** ADR `0010-frontend-interaction-system.md`, `@axe-core/playwright` audits (0 serious/critical), lazy-loading proof (`landing-requests.json`), and passing snapshot E2E suite.

## 6. Frontend Product Screens — Prompt F2 (2D, NO 3D)
- **Objective:** Derive Zod schemas from `docs/openapi.json` and implement dual `api` / `snapshot` clients (`f2Client.ts`), `RoleGuard`, Today's 20 (`/app`) with lazy `SkuDrawer` + Fix Card, Store Floor (`/app/floor`), mobile-first Verify Mode (`/app/verify`) with IndexedDB offline queue (`auth_paused` safe, payloads only), HQ Queue (`/app/hq`), Blind Spots (`/app/blind-spots`), Store Health (`/app/health`, `/app/health/[store]`), live Impact (`/app/impact`), Model Lab (`/app/lab`), and Admin Console (`/app/admin` with XHR dataset upload & run polling). Add dual-build Playwright (`chromium` + Zod-validated `api-mocked`).
- **Outcome:** All 25 product/auth/landing routes compiling cleanly in both `snapshot` (`.next`) and `api` (`.next-api`) modes with honest OpenAPI gap states.

## 7. Wake-on-Interaction, Comfort Sizing & Defect Fixes
- **Objective:** Add `<html data-wake="asleep">` blank-canvas gate waking on first trusted interaction (pointer travel `>= 6 px`, wheel, touch, pointerdown, real scroll `>= 2 px` after `400 ms`, keydown, focusin) with shared `IntersectionObserver` (`rootMargin: "0px 0px -10% 0px"`, threshold `0.08`), `<noscript>` and `@media print` visibility overrides. Scale all typography (`>= 16 px` body, `>= 14 px` labels/charts) and interactive targets (`>= 44 px`, `52 px` buttons, `60 px` hero CTAs) via Tailwind v4 `@theme` overrides. Confirm and fix defects D1–D22 (duplicate IDs, hero phantom toggle, compare slider, flip cards, `CountUp` flash, mobile More sheet, store date waterfall, shortcut guards, sticky table/tooltip/hover, toast pause & error persistence, idempotent dialog close, tree-shaken `echarts/core` with `role="img"`, event copy alignment, error boundary sanitization, dead artifact removal, visible focus rings, verify swipe reset, mobile header menu, store switcher scoping, palette parity test, shared reveal observer).
- **Outcome:** New `wake.spec.ts` (7/7 passing), `wake-and-guards.test.ts` (8/8 passing), zero horizontal overflow from `360` to `1920 px`, and `0` serious/critical Axe violations after `revealAll`.

## 8. Final Hackathon Submission Cleanup (`ZE26R21_RT01`)
- **Objective:** Restructure repo on branch `cleanup` to exact root layout (`README.md`, `.gitignore`, `FULL_CODE/`, `submission/`, plus git-ignored `delete/`), remove local `.env` (flagging variables for rotation), move unused artifacts/caches/build outputs to `delete/` with `delete/REPORT.md`, add `FULL_CODE/LICENSE` (MIT, `Team ZE26R21`, 2026) and `FULL_CODE/prompt.md`, merge `ARCHITECTURE.md` into root `README.md`, verify in a fresh clone, and build `ZE26R21_RT01.zip`.
- **Outcome:** Clean, verified, zero-placeholder submission archive `ZE26R21_RT01.zip`.
