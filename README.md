# Phantom Radar — Team ZE26R21 · Use Case RT01

**Find the shelves your inventory system thinks are full, ranked daily before store opening.**

Hackathon submission by **Team ZE26R21** (Use Case **RT01** — Retail Phantom Stock-Out Detector, Retail R1 pack).

---

## 1. What it does

Phantom Radar turns daily retail POS sales, end-of-day inventory, promotion calendars, holiday masks, and store/SKU master records into an actionable, strictly causal (`<= D - 1`) morning verification workflow:

- **Top-20 Morning Checklist (`/app`):** Ranks at most **20 SKUs per store per day** with deterministic plain-English template reasons built strictly from measured numbers, typology labels (`phantom`, `misplaced` hypothesis, `delisted`), evidence strength scores, keyboard shortcuts (`j`/`k`/`Enter`/`v`), formula-safe CSV export, and a lazy-loaded SKU evidence drawer with 60-day ECharts sales-vs-stock plots.
- **Official Submission Export (`submission/R1_predictions.csv`):** Deterministic batch CLI generating `date, store_id, sku_id, rank, confidence, reason, predicted_type` across all 25 stores × 28 days × 20 rows (`14,000` prediction rows).
- **2D Store Floor (`/app/floor`) & Verify Mode (`/app/verify`):** Interactive CSS-grid aisle wall with roving keyboard navigation and an accessible list toggle, paired with a mobile-first verification card deck supporting touch swipes, cause chips, undo, and an IndexedDB offline verdict queue (stores verdict payloads only — never tokens or cookies).
- **HQ, Insight & Governance Views:** Read-only systemic multi-store queue (`/app/hq`), blind-spot cycle-count coverage heat grid (`/app/blind-spots`), weekly store health estimates with uncertainty bands (`/app/health`), interactive assumption-tagged rupee-impact calculator (`/app/impact`), Model Lab backtest comparisons (`/app/lab`), and Admin Console (`/app/admin` with XHR dataset upload, run polling, config rollback, invites, access requests, and tamper-evident audit verification).
- **Wake-on-Interaction, Comfort-Sized 2D UI:** Bright `#FFF7E8` light and `#14171F` warm stockroom dark themes with strict flat retail styling (zero 3D/WebGL, gradients, glow, glassmorphism, or emoji). First paint shows a blank background canvas (`data-wake="asleep"`) until the first real pointer move, wheel, touch, scroll, keydown, or focus; `<noscript>` and `@media print` keep all content visible. Minimum `16 px` body text, `14 px` labels/charts, and `44 × 44 px` touch targets (`52–60 px` primary actions).

---

## 2. Problem it solves

Retail ERP systems frequently report positive on-hand stock for an SKU whose shelf facing is physically empty due to theft, damage, receiving errors, or misplacement. Because recorded stock sits above zero, automatic replenishment never triggers and online storefronts keep listing the item as available — silently draining margin and customer trust.

Checking every SKU in a store daily is impossible (800+ packaged SKUs per store). Store managers need a short, trustworthy morning walk list capped at **20 items** that separates true phantom stock-outs from chronic delisted decoys, flags chain-wide supplier shortages once at HQ instead of burning checks across dozens of stores, and shows transparent evidence for every flag.

---

## 3. How to run it

### Prerequisites

- **Python** `>= 3.12` (tested on `3.13.7`) + [`uv`](https://docs.astral.sh/uv/)
- **Node.js** `24.19.0` (see `FULL_CODE/web/.nvmrc`) + `corepack pnpm` (`12.29.0`)
- Optional: GNU `make` (on Windows without `make`, run the underlying commands listed below)

### Install & Run (Local Full Stack)

1. Copy the environment template and generate a fresh random `SESSION_SECRET`:
   ```bash
   cp FULL_CODE/.env.example FULL_CODE/.env
   python -c "import secrets; print(secrets.token_urlsafe(32))"
   ```
   Paste the generated value into `FULL_CODE/.env` for `SESSION_SECRET`.
2. Set up the backend, migrate SQLite, seed synthetic data, and run FastAPI on `:8000`:
   ```bash
   cd FULL_CODE/server
   uv sync --locked
   uv run alembic upgrade head
   uv run python -m cli.create_admin
   uv run python -m cli.seed_synthetic
   uv run python -m cli.detect_basic
   uv run uvicorn app.main:app --port 8000
   ```
3. In a second terminal, install and start Next.js on `:3000`:
   ```bash
   cd FULL_CODE/web
   corepack enable
   pnpm install --frozen-lockfile
   pnpm dev --port 3000
   ```
4. Open `http://127.0.0.1:3000/`. *(Tip: move the mouse, scroll, tap, or press any key to wake the canvas.)*

### Run Offline Demo Mode (Zero Backend Required)

```bash
cd FULL_CODE/server
uv sync --locked
uv run python -m cli.export_snapshot
cd ../web
NEXT_PUBLIC_DATA_SOURCE=snapshot pnpm build
NEXT_PUBLIC_DATA_SOURCE=snapshot pnpm start --port 3000
```

### Generate Official Submission CSV (`submission/R1_predictions.csv`)

```bash
cd FULL_CODE/server
uv sync --locked
uv run python -m cli.submit --data-dir /path/to/R1_pack/data --out-dir ../../submission
```

*(If `models/learned_ranker.json` is absent, `cli.submit` deterministically trains it from public `dev_truth.csv` using `learned_seed=42` before emitting predictions.)*

### Environment Variables (`FULL_CODE/.env.example`)

All configuration is read from environment variables or `FULL_CODE/.env` via typed Pydantic settings (`FULL_CODE/server/app/settings.py`) and Next.js config (`FULL_CODE/web/next.config.ts`). See `FULL_CODE/.env.example` for the complete template.

| Variable | Purpose | Required | Sample non-secret value |
|---|---|---|---|
| `APP_ENV` | Runtime mode (`development`, `test`, `production`) | Required | `development` |
| `DEBUG` | Debug flag (rejected outside `development`) | Optional | `false` |
| `UVICORN_RELOAD` | Auto-reload flag (rejected outside `development`) | Optional | `false` |
| `DATABASE_URL` | SQLAlchemy DB URL (Phase A SQLite, Phase B Postgres) | Required | `sqlite:///./phantom_radar.db` |
| `SESSION_SECRET` | Random 32+ byte signing secret (never commit real value) | Required | `replace-with-32-plus-random-bytes-never-commit-real-value` |
| `DATA_DIR` | Canonical Parquet history directory (relative to `FULL_CODE/`) | Optional | `./data/parquet` |
| `RAW_DATA_DIR` | Official R1 input pack directory (git-ignored) | Optional | `./data/raw` |
| `PREDICTIONS_DEV_PATH` | Dev-window predictions CSV path | Optional | `./reports/R1_predictions_dev.csv` |
| `PREDICTIONS_TEST_PATH` | Official test-window predictions CSV path | Optional | `../submission/R1_predictions.csv` |
| `EVIDENCE_SCORE_PATH` | Official dev evaluator summary JSON path | Optional | `./reports/r1_dev_score.json` |
| `ALLOWED_ORIGINS` | Exact comma-separated CORS & CSRF allowed origins (no `*`) | Optional | `http://localhost:3000` |
| `COOKIE_SECURE` | Require `Secure` cookie flag (must be `true` in `production`) | Optional | `false` |
| `SESSION_IDLE_MINUTES` | Sliding session idle timeout in minutes | Optional | `30` |
| `SESSION_ABSOLUTE_HOURS` | Absolute session lifetime in hours | Optional | `12` |
| `REQUEST_MAX_BODY_BYTES` | Max HTTP request payload bytes (10 MiB) | Optional | `10485760` |
| `MAX_UPLOAD_MB` | Max streaming multipart dataset upload MiB (500 MiB) | Optional | `500` |
| `BACKEND_URL` | FastAPI origin targeted by Next.js `/api/*` rewrites | Optional | `http://localhost:8000` |
| `NEXT_PUBLIC_DATA_SOURCE` | Frontend mode (`snapshot` or `api`, inlined at build time) | Optional | `snapshot` |
| `NEXT_DIST_DIR` | Next.js build output folder (`.next` or `.next-api`) | Optional | `.next` |

### Data Location

- **Committed synthetic sample fixtures:** `FULL_CODE/data/samples/` (`observations_sample.csv`, `skus_sample.csv`, `stores_sample.csv`, `truth_sample.csv`) and `FULL_CODE/web/tests/fixtures/snapshot.sample.json`.
- **Official R1 pack (not committed, git-ignored):** Place `daily_sales_inventory.parquet`, `store_master.csv`, `sku_master.csv`, `promotion_calendar.csv`, `holiday_calendar.csv`, `dev_labels.csv`, and `dev_truth.csv` in `FULL_CODE/data/raw/data/` (or pass `--data-dir` / `RAW_DATA_DIR`).
- **Generated prediction output:** `submission/R1_predictions.csv` at the repository root (`14,000` rows: 25 stores × 28 days × 20 ranked SKUs, header `date,store_id,sku_id,rank,confidence,reason,predicted_type`).
- **Empirical reports & metrics:** `FULL_CODE/reports/` (`backtest_*.json/.md`, `learned_ranker_validation.json/.md`, `r1_dev_score.json`, `impact.json`, `asof_check*.json`, `perf/*.json`).

---

## 4. How to run tests

### Backend Tests, Lint, Types & Audit

```bash
cd FULL_CODE/server
uv sync --locked
uv run ruff check . ../scripts
uv run ruff format --check . ../scripts
uv run lint-imports
uv run mypy app cli engine tests
uv run pytest
uv run python -m cli.submit --sample
uv run python ../scripts/verify_asof.py --sample
uv run pip-audit
```

Expected result: `ruff`, `lint-imports`, `mypy`, `pytest`, sample submission generation, as-of parity check (`0` diffs), and `pip-audit` all exit `0`.

### Frontend Lint, Types, Unit Tests, E2E & Audit

```bash
cd FULL_CODE/web
corepack enable
pnpm install --frozen-lockfile
pnpm lint
pnpm exec prettier --check .
pnpm exec next typegen
pnpm exec tsc --noEmit
pnpm test
pnpm audit --audit-level high --prod
```

Expected result: ESLint clean, Prettier clean, TypeScript clean, Vitest `8/8` test files (`35/35` tests) passing (including wake predicates, reveal helpers, comfort sizing & focus-ring guards, palette parity, landing ID uniqueness, and 3D library ban), and `No known vulnerabilities found`.

### Dual-Build Playwright E2E (Snapshot + Zod-Validated Mocked API)

```bash
cd FULL_CODE/web
pnpm exec playwright install --with-deps chromium
NEXT_PUBLIC_DATA_SOURCE=snapshot NEXT_DIST_DIR=.next pnpm build
NEXT_PUBLIC_DATA_SOURCE=api NEXT_DIST_DIR=.next-api pnpm build
NEXT_PUBLIC_DATA_SOURCE=snapshot PLAYWRIGHT_WITH_API=1 CI=1 pnpm exec playwright test
```

Expected result: `28/28` Playwright tests pass (including `wake.spec.ts` wake triggers/no-JS/print/reduced-motion/jump links, Axe checks with `0` serious/critical violations, `chromium` snapshot screens, and `api-mocked` RBAC journeys for `store_manager`, `regional_analyst`, and `admin`).

### Compliance Checks

```bash
cd FULL_CODE/server
uv run python ../scripts/check_forbidden_constructs.py
uv run python ../scripts/check_contrast.py
uv run python ../scripts/check_ci.py
```

---

## 5. Architecture

*(Merged from the former `ARCHITECTURE.md` and updated to match the implemented 2D web architecture.)*

Phantom Radar is a three-part system: a **pure detection engine** (deterministic Python maths scoring SKU silence strictly up to `D - 1`), a **secure server** (FastAPI enforcing sessions, RBAC, store scoping, verdicts, and tamper-evident audits), and a **responsive 2D web app** (Next.js App Router turning outputs into a fast, accessible phone/desktop workspace).

### System Context

```mermaid
flowchart LR
    M["Store manager (phone)"] --> W
    A["Regional analyst / HQ planner"] --> W
    AD["Admin"] --> W
    subgraph Phantom_Radar["Phantom Radar"]
        W["Web app (Next.js 16)"]
        S["Server API (FastAPI)"]
        E["Detection engine (pure Python)"]
        D[("Data stores (SQLite + Parquet)")]
    end
    W --> S --> D
    S --> E
    F["Official RT-01 files (sales, stock, promo, stores)"] -->|ingest| S
    SC["Organisers evaluate.py"] -.->|scores submission CSV| S
```

There are **zero** third-party runtime APIs in the core product.

### Containers & Runtime Flow

```mermaid
flowchart TB
    subgraph Browser
        UI["Next.js 2D UI + ECharts (core)"]
        IDB[("IndexedDB (offline verdict payloads only)")]
    end
    subgraph Web["Web server"]
        N["Next.js server (rewrites /api -> API)"]
    end
    subgraph API["API server"]
        R["Routers"] --> SV["Services"] --> RP["Repositories (Scope-enforced)"]
        SV --> EN["Engine package"]
    end
    subgraph Jobs["CLI jobs"]
        CLI["ingest, detect, backtest, export_snapshot, train, submit"]
    end
    subgraph Storage
        DB[("App DB (SQLite Phase A / Postgres Phase B)")]
        PQ[("Canonical Parquet history")]
        MD[("Model + report artifacts")]
    end
    UI --> N --> R
    UI -.-> IDB
    RP --> DB
    CLI --> EN
    CLI --> PQ
    CLI --> DB
    CLI --> MD
    EN --> MD
```

Why two stores: raw retail history is millions of daily rows (`7,970,112` rows across 548 days × 14,544 stocked store-SKU pairs in R1), so canonical history stays in Parquet queried via DuckDB. Only precomputed daily lists, evidence, verdicts, users, configs, and the audit chain go into the relational database.

### Detection Engine Pipeline (`FULL_CODE/server/engine/`)

```mermaid
flowchart LR
    A["L1 Contract & quality gates"] --> B["L2 Expected demand"]
    B --> C["L3 Two-state HMM filter"]
    C --> D["L4 Evidence features"]
    D --> E["L7 Typology"]
    E --> F["I1 Systemic router"]
    F --> G["I2 Onset & cause hypotheses"]
    G --> H["I3 Detectability / blind spots"]
    H --> I["L8 Top-20 optimiser + decoy demotion"]
    I --> J["Daily list + template reasons"]
    J --> K["Verdicts"]
    K --> L["I4 Fix closure & gated recovery"]
    L -->|reset + labels| C
    M[["Optional gated ML (LightGBM + Platt)"]] -.-> I
```

Engine invariants (enforced by automated tests):
1. **Strictly causal (`<= D - 1`):** Perturbing any row on or after day `D` yields byte-identical day-`D` predictions (`scripts/verify_asof.py`).
2. **Pure:** No network I/O, no DB access, no wall clock, explicit seeds, single `EngineConfig` dataclass.
3. **Budgeted:** At most **20** rows per store per day (empty slots permitted if fewer qualify).
4. **Honest silence:** Outage nulls carry forward causally; closed store-days and genuine zero-stock days never add phantom evidence.
5. **Graceful disablement:** Optional hypotheses (e.g. cause ranking, misplaced) switch off explicitly when required inputs are absent.

### Key Operational Flows

```mermaid
sequenceDiagram
    participant P as Phone / Browser
    participant Q as Offline Queue (IndexedDB)
    participant W as Next.js (/api rewrite)
    participant A as FastAPI (Trust Boundary)
    participant R as Scoped Repository / Engine
    P->>W: Open Today's 20
    W->>A: GET /v1/stores/{id}/daily-list (HttpOnly cookie)
    A->>A: Validate session, CSRF, policy, build Scope
    A->>R: Query ranked rows (Scope required)
    R-->>A: At most 20 rows + template reasons
    A-->>W: Allow-listed JSON
    W-->>P: PriceTag list + lazy ECharts on intent
    P->>Q: Record verdict + idempotency key
    Q->>A: POST /v1/stores/{id}/verdicts (retry + auth_paused safe)
    A->>A: Append-only write + hash-chained audit entry
```

### Security Architecture

- **Browser → API:** Same-origin `/api/*` rewrite, `HttpOnly` opaque session cookie (`pr_session`, SHA-256 hash stored server-side), `X-Requested-With` CSRF header + `Origin` validation, strict CSP (`script-src 'self' 'unsafe-inline'`, `connect-src 'self'`, no `unsafe-eval`, no remote origins), and rate/lockout limits.
- **API internals:** Deny-by-default `ROUTE_POLICIES`, server-derived `Scope` objects passed into every repository query, strict Pydantic validation, generic error responses (no secret leakage).
- **Auditability:** Hash-chained append-only audit log with verification endpoint; CI AST scanner (`check_forbidden_constructs.py`) blocks `eval`, `exec`, `pickle`, `dangerouslySetInnerHTML`, `innerHTML`, SSL bypass, and banned 3D/animation packages.
- **Offline safety:** IndexedDB stores verdict payloads only — never session tokens, cookies, or credentials.

### Frontend Architecture (`FULL_CODE/web/`)

- **Zero 3D / Zero animation libraries:** Built purely with React 19.3, Next.js 16.5.2 (`cacheComponents: true`, `partialPrefetching: true`), Tailwind v4, CSS scroll-driven animations, native `<dialog>` / Popover API, and tree-shaken `echarts/core` loaded only on intent.
- **Wake-on-interaction & shared reveal observer:** `lib/interact/wake.ts` gates first paint (`data-wake="asleep"`) until the first trusted interaction; `lib/interact/reveal.ts` runs one shared `IntersectionObserver` across all `<Reveal>` units.
- **Accessibility & comfort sizing:** Semantic HTML, visible 2 px `:focus-visible` rings, roving `tabIndex` floor grid + accessible list view, `@media (prefers-reduced-motion: reduce)` opacity-only transitions, `<noscript>` and `@media print` overrides, `>= 16 px` body / `>= 14 px` labels & charts, `>= 44 px` touch targets.

### Measured Evaluation Summary (`dev labels, synthetic pack`)

| Variant | Evaluation Scope | `precision@20` | Row Recall | Episode Recall | Delisted Share |
|---|---|---:|---:|---:|---:|
| Official `baseline.py` (`N=7`) | Full dev window (1,183 store-days) | `0.3965` | `0.4051` | `0.1991` | `0.0520` |
| Phantom Radar Rules | Full dev window (1,183 store-days) | `0.4327` | `0.4421` | `0.2305` | `0.0038` |
| **Phantom Radar Learned (gated)** | **Held-out 5-fold store-grouped CV (`>= 2026-07-26`)** | **`0.5064`** | **`0.5043`** | **`0.3361`** | **`0.0005`** |
| Phantom Radar Learned (dev export) | Full dev window (in-sample on 13 dev stores) | `0.5872` (ceiling `0.8656`) | `0.5999` | `0.3351` | `0.0003` |

Rupee-impact arithmetic (`python -m cli.impact`, `FULL_CODE/docs/IMPACT.md`): `INR 466,059/yr` net on 13 dev stores (`INR 896,268/yr` scaled to 25 stores using out-of-sample `p@20 = 0.5064`, assumption-tagged with 5,000-draw Monte Carlo uncertainty bands).

### Key Decisions & Rejected Alternatives

| Decision | Chosen | Rejected & why |
|---|---|---|
| Core detector | Statistical Negative-Binomial / log-odds HMM | Generic anomaly detectors / deep nets (hard to explain, limited labelled data) |
| Sessions | Opaque server-side sessions (`HttpOnly` cookie) | JWTs (harder revocation, wider attack surface) |
| Raw history | Parquet queried via DuckDB | Loading 7.97M+ rows into a small relational DB |
| Explanations | Deterministic templates from measured evidence | Free-form runtime LLM text (hallucination / wrong-number risk) |
| Forecasting service | In-repo deterministic engine | Amazon Forecast (closed to new customers as of 2024-07-29) |
| UI rendering | Flat 2D CSS/SVG + tree-shaken `echarts/core` | Heavy 3D/WebGL/animation libraries (slower on phones, unnecessary complexity) |

### Deployment Profiles (Design Overview)

- **Profile A (Local — implemented & verified):** Local Python + Next.js or snapshot demo mode (`NEXT_PUBLIC_DATA_SOURCE=snapshot`).
- **Profile B1 / B2 (Cloud single-box / PaaS — optional target):** Single EC2 with Docker Compose + Postgres 16 + TLS proxy, or managed PaaS (Vercel + Render + Supabase).
- **Profile C (Scale-out — design only, not built):** CloudFront → ALB → ECS Fargate (`web`, `api`, scheduled `detect` task) + RDS Postgres (RLS) + S3 + Secrets Manager + CloudWatch.

### Main Components

| Folder / Module | Responsibility |
|---|---|
| `submission/` | Official R1 prediction output (`R1_predictions.csv`, 14,000 rows). |
| `FULL_CODE/server/engine/` | Pure deterministic causal demand, HMM filter, features, typology, reasons, optimiser, LightGBM/Platt re-ranker, systemic router, onset/causes, detectability, fix closure, impact math. |
| `FULL_CODE/server/app/routers/` | Thin Pydantic-validated FastAPI HTTP routes (`/v1/auth/*`, `/v1/stores/*`, `/v1/analytics/*`, `/v1/insights/*`, `/v1/impact*`, `/v1/model-lab/*`, `/v1/datasets`, `/v1/runs/*`, `/v1/admin/*`, `/v1/evidence`). |
| `FULL_CODE/server/app/services/` | Access control, ingest validation/quarantine pipeline, closure math, and daily-list orchestration. |
| `FULL_CODE/server/app/repositories/` | `Scope`-enforced SQLAlchemy ORM repositories and read-only DuckDB Parquet reader. |
| `FULL_CODE/server/app/security/` | Argon2id password hashing, SHA-256 session store, CSRF checks, middleware headers, deny-by-default `ROUTE_POLICIES`, and hash-chained audit logging. |
| `FULL_CODE/server/cli/` | Offline CLI jobs (`submit`, `train`, `backtest`, `impact`, `export_snapshot`, `profile`, `ingest`, `detect`, `create_admin`, `seed_synthetic`). |
| `FULL_CODE/server/migrations/` | Alembic database schema migrations. |
| `FULL_CODE/server/tests/` & `tests_real/` | Unit, Hypothesis property, causality, security, integration, and real-pack verification tests. |
| `FULL_CODE/web/app/` | Next.js 16 App Router pages (`/`, auth screens, `/app` Today's 20, `/app/floor`, `/app/verify`, `/app/analytics`, `/app/health`, `/app/impact`, `/app/hq`, `/app/blind-spots`, `/app/lab`, `/app/admin`, `/app/sku`, `/app/about`, `/app/architecture`). |
| `FULL_CODE/web/components/` | Shared `AppShell`, UI primitives, lazy SKU drawer, ECharts wrappers (`echarts/core`), interaction/wake primitives, auth split layout, and admin dataset uploader. |
| `FULL_CODE/web/lib/` | Typed Zod schemas derived from `openapi.json`, dual `api`/`snapshot` clients, `offlineQueue.ts` (IndexedDB), `nav.ts` registry, `roles.ts`, `tokens.ts`, `interact/wake.ts`, `interact/reveal.ts`. |
| `FULL_CODE/web/tests/` | Vitest unit/guard tests (`8` files) and Playwright E2E suites (`chromium` snapshot, `api-mocked`, `wake.spec.ts`, Axe audits). |
| `FULL_CODE/scripts/` | Automated compliance, CI validation, OpenAPI export, secret scan, WCAG contrast check, submission validator, and as-of leakage prover. |
| `FULL_CODE/docs/` | ADRs (`0002`–`0010`), `openapi.json`, `API.md`, `ENGINE.md`, `EVIDENCE.md`, `FRONTEND.md`, `IMPACT.md`, `THIRD_PARTY_LICENSES.md`. |
| `FULL_CODE/data/samples/` | Tracked synthetic sample CSVs for CI and local smoke checks. |
| `FULL_CODE/reports/` | Empirical backtest, validation, impact, performance, and as-of proof outputs. |

---

## 6. AI usage

- **(a) Runtime models used:** **LightGBM** (offline deterministic gradient-boosted binary re-ranker + 3-class type head) paired with **Platt scaling** calibration, trained strictly locally on public `dev_truth.csv` (`models/learned_ranker.json`, `seed=42`) alongside a statistical Negative-Binomial / two-state log-odds HMM detector. No runtime LLMs or generative AI models are used.
- **(b) External AI APIs used:** **None.** Confirmed by AST/source inspection — zero runtime calls to OpenAI, Anthropic, Gemini, Bedrock, or any external network API.
- **(c) Runtime agents:** **None.**
- **(d) Coding assistants used to build the project:** **Google Antigravity** (agentic coding assistant) was used to scaffold specifications, detection engine code, FastAPI routes/security, Next.js UI screens, tests, documentation, and cleanup scripts. All architecture decisions, data contracts, security checks, and test runs were reviewed and verified by **Team ZE26R21**.

---

## 7. Pre-built code, templates and snippets

The full machine-generated dependency and licence inventory lives in `FULL_CODE/docs/THIRD_PARTY_LICENSES.md`. Major frameworks, libraries, and starter templates used:

- **Backend (`FULL_CODE/server/pyproject.toml`):** FastAPI, Uvicorn, Pydantic / pydantic-settings, SQLAlchemy, Alembic, DuckDB, PyArrow, Pandas, NumPy, LightGBM, Argon2-cffi, HTTPX; dev/test tooling: pytest, Hypothesis, mypy, ruff, import-linter, pip-audit, PyYAML.
- **Frontend (`FULL_CODE/web/package.json`):** Started from `create-next-app` App Router + Tailwind template (MIT); uses Next.js `16.5.2`, React `19.3.1`, Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), ECharts `6.1.0` (`echarts/core`), Zod `4.6.7`, Google Fonts via `next/font/google` (`Bricolage Grotesque`, `DM Sans`, `JetBrains Mono`, OFL-1.1); dev/test tooling: TypeScript, ESLint, Prettier, Vitest, Playwright, `@axe-core/playwright` (`MPL-2.0`).
- **Original in-repo assets:** Inline SVG icon set (`FULL_CODE/web/components/ui/Icons.tsx`) and `Logo.tsx` were authored directly in-repo (zero remote icon fonts or stock illustrations).

---

## 8. Limitations and known issues

- All reported accuracy metrics come from the synthetic R1 `dev_labelled` split (13 stores); `test_hidden` evaluation labels (12 stores) are hidden and never accessed.
- `misplaced` typing is inferred without shelf cameras or RFID sensors and is labelled `hypothesis` throughout the UI and outputs.
- OpenAPI gaps surfaced honestly in the UI: `/app/floor` shows `+N not flagged` (no full-catalog endpoint), `/app/hq` systemic queue is read-only (no status mutation endpoint), `/app/lab` omits reliability curve points, and `/app/admin` omits invite revocation.
- Phase A uses SQLite with application-enforced `Scope` isolation and in-memory single-instance login rate limiting; Postgres RLS and distributed limiters belong to Phase B cloud deployment.
- Physical-phone animation smoothness and GitHub Actions cloud execution require manual post-push verification.

---

## 9. License

This project is licensed under the **MIT License** — copyright **Team ZE26R21 (2026)**. See [`FULL_CODE/LICENSE`](FULL_CODE/LICENSE).
