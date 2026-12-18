# Phantom Radar

**Find the products your inventory system says are on the shelf, but customers cannot buy.**

TalentAP Mega Hackathon 2026 · Retail R1 ("The Phantom Stock-Out Detector") · **Team Trailblazers, MLRIT Hyderabad**

> **Notice on guidelines & data:** All reported evaluation metrics come from public `dev_labels.csv` / `dev_truth.csv` on the official **synthetic** R1 pack (`dev labels, synthetic pack`). The 12 `test_hidden` evaluation labels (`2026-09-03..2026-09-30`) are hidden and never accessed or estimated.

---

## What it does and the problem it solves

A store's ERP says SKU X has 6 units in stock, so the system stops reordering and keeps the item listed online — yet the shelf is physically empty (lost, stolen, damaged, or misplaced). Phantom Radar ranks at most **20 SKUs per store per day** before store opening using strictly causal (`<= D - 1`) daily sales, on-hand stock, promotions, holidays, and master attributes, outputting:

1. **Official Ranked List (`submission/R1_predictions.csv`):** `date, store_id, sku_id, rank, confidence, reason, predicted_type` covering all 25 stores across `2026-09-03..2026-09-30`.
2. **Evidence-Based Reasons & Stretch Typing:** Template-rendered plain-English reasons plus `predicted_type` (`phantom`, `misplaced`, `delisted`, or blank) with delisted decoy demotion.
3. **Assumption-Tagged Rupee Impact ([docs/IMPACT.md](docs/IMPACT.md)):** Transparent financial arithmetic, Monte-Carlo range over assumptions only, and sensitivity table.
4. **Scoped Web App & API:** FastAPI service (`/healthz`, `/v1/auth/*`, `/v1/stores`, `/v1/stores/{store_id}/daily-list`, `/v1/analytics/*`, `/v1/insights/*`, `/v1/impact`, `/v1/model-lab/summary`, `/v1/admin/*`, `/v1/datasets`, `/v1/runs/*`, `/v1/evidence`) with Argon2id sessions, RBAC + store scoping, CSRF, and tamper-evident audit chain behind a Next.js App Router frontend (`/`, `/app`, `/app/floor`, `/app/verify`, `/app/analytics`, `/app/health`, `/app/impact`, `/app/hq`, `/app/blind-spots`, `/app/lab`, `/app/admin`, `/app/architecture`, `/app/sku`, `/app/about`, `/login`, `/signup`, `/access-request`, `/pending`, `/reset-password`).

---

## Official Submission Zip Layout

Inside the submitted `TrailBlazers_R1.zip`:

```text
TrailBlazers_R1.zip
├── README.md                        # Setup, methodology, compliance & evidence guide
├── .gitignore                       # Ignores data/ (except tracked data/samples/), models/, .env, .venv/, node_modules/, dist/
├── submission/
│   └── R1_predictions.csv           # Submitted predictions (25 stores x 28 days x 20 = 14,000 rows)
└── FULL_CODE/                       # Complete codebase and documentation
```

*(When running from inside an unpacked `TrailBlazers_R1.zip`, `cd FULL_CODE` first, and pass `--out-dir ../../submission` to overwrite the top-level `submission/R1_predictions.csv`. If `models/learned_ranker.json` is absent on a fresh clone/unzip, `cli.submit` deterministically trains it from `dev_truth.csv` using `learned_seed=42` before generating predictions.)*

---

## How to run

### Prerequisites

- Python `>= 3.12` (tested on `3.13.7`) + [`uv`](https://docs.astral.sh/uv/)
- Node.js `>= 22` + `corepack pnpm` (for the web app & CI web checks)

### Environment Variables (`.env.example`)

Copy `.env.example` to `.env` before running the web server locally (never commit `.env`).

| Variable | Purpose | Default / Dummy in `.env.example` |
|---|---|---|
| `APP_ENV` | Runtime mode (`development`, `test`, `production`) | `development` |
| `DEBUG` | Debug flag (rejected if `true` outside `development`) | `false` |
| `UVICORN_RELOAD` | Auto-reload flag (rejected if `true` outside `development`) | `false` |
| `DATABASE_URL` | SQLAlchemy DB URL (Phase A SQLite, Phase B Postgres) | `sqlite:///./phantom_radar.db` |
| `SESSION_SECRET` | Random 32+ byte secret (`python -c "import secrets; print(secrets.token_urlsafe(32))"`) | Dummy placeholder (`replace-with-...`) |
| `DATA_DIR` | Directory holding canonical Parquet history files | `./data/parquet` |
| `RAW_DATA_DIR` | Directory holding git-ignored official R1 pack (`data/raw/`) | `./data/raw` |
| `ALLOWED_ORIGINS` | Exact comma-separated CORS & CSRF allowed web origins | `http://localhost:3000` |
| `COOKIE_SECURE` | Require `Secure` cookie flag (must be `true` in `production`) | `false` |
| `SESSION_IDLE_MINUTES` | Sliding idle session timeout in minutes | `30` |
| `SESSION_ABSOLUTE_HOURS` | Absolute session lifetime in hours | `12` |
| `REQUEST_MAX_BODY_BYTES` | Request payload size limit in bytes | `10485760` |
| `MAX_UPLOAD_MB` | Hard streaming multipart dataset upload cap in MiB | `500` |
| `BACKEND_URL` | Origin to which Next.js forwards `/api/*` rewrites | `http://localhost:8000` |

### Data Location (`RAW_DATA_DIR`)

Place the unpacked official R1 pack (`daily_sales_inventory.parquet`, `store_master.csv`, `sku_master.csv`, `promotion_calendar.csv`, `holiday_calendar.csv`, `dev_labels.csv`, `dev_truth.csv`) under `data/raw/data/` (git-ignored) or point `--data-dir` / `RAW_DATA_DIR` to the folder on disk.

### Generate Submission CSV (Offline Pipeline)

**Linux / macOS (`bash`):**
```bash
cd server && uv sync --locked && uv run python -m cli.submit --data-dir /path/to/R1_pack/data --out-dir ../submission
```

**Windows (`PowerShell`, from repo root or `FULL_CODE/`):**
```powershell
uv --directory server sync --locked
uv --directory server run python -m cli.submit --data-dir C:\path\to\R1_pack\data --out-dir ..\submission
```

Verify submission schema & no-look-ahead (`verify_asof.py`):

```bash
uv --directory server run python ../scripts/validate_submission.py ../submission/R1_predictions.csv --store-master /path/to/R1_pack/data/store_master.csv
uv --directory server run python ../scripts/verify_asof.py --data-dir /path/to/R1_pack/data
```

*(Note: `reports/asof_check.json` is an earlier `verify_asof.py` run; after regenerating `submission/R1_predictions.csv`, re-run `scripts/verify_asof.py --data-dir /path/to/R1_pack/data` against the R1 pack directory to verify the active submission.)*

### Run the Backend API & Web App Locally

1. Create `.env` from `.env.example` and replace `SESSION_SECRET` with a fresh random secret.
2. Migrate the database, create the first admin interactively, seed synthetic data, and launch FastAPI on `:8000`:
   ```bash
   cd server
   uv sync --locked
   uv run alembic upgrade head
   uv run python -m cli.create_admin
   uv run python -m cli.seed_synthetic
   uv run python -m cli.detect_basic
   uv run uvicorn app.main:app --port 8000
   ```
3. In a second terminal, start Next.js on `:3000`:
   ```bash
   cd web
   corepack pnpm install --frozen-lockfile
   corepack pnpm dev --port 3000
   ```
4. *(Optional snapshot mode)* Export static demo data to `web/public/demo/snapshot.json` (git-ignored) via `uv --directory server run python -m cli.export_snapshot`, or run in live `api` mode (`ALLOWED_ORIGINS=http://127.0.0.1:3000,http://localhost:3000`).
5. Open `http://127.0.0.1:3000/` (landing), `/app` (Today's 20), `/app/floor`, `/app/verify`, `/app/analytics`, `/app/health`, `/app/impact`, `/app/hq`, `/app/blind-spots`, `/app/lab`, `/app/admin`, `/app/architecture`, `/app/sku`, or `/app/about`, and sign in with the admin account (or an admin-issued single-use invite). For dual-build E2E testing (`snapshot` + mocked `api` mode), run `make e2e` (builds `.next` and `.next-api`, then launches Playwright with `PLAYWRIGHT_WITH_API=1`).

---

## How to run the tests

### Standard CI Gate (No Official Data Required)

**Linux / macOS (`make`):**
```bash
make ci
```

**Windows (`PowerShell`, without `make`):**
```powershell
uv --directory server sync --locked
uv --directory server run ruff check . ../scripts
uv --directory server run ruff format --check . ../scripts
uv --directory server run lint-imports
uv --directory server run python ../scripts/check_ci.py
uv --directory server run python ../scripts/check_forbidden_constructs.py
uv --directory server run python ../scripts/check_repo_hygiene.py
uv --directory server run python ../scripts/scan_secrets.py
uv --directory server run mypy app cli engine tests
uv --directory server run pytest
uv --directory server run python -m cli.submit --sample
uv --directory server run python ../scripts/verify_asof.py --sample
uv --directory server run pip-audit
Push-Location web; corepack pnpm install --frozen-lockfile; corepack pnpm lint; corepack pnpm exec prettier --check .; corepack pnpm exec next typegen; corepack pnpm exec tsc --noEmit; corepack pnpm test; corepack pnpm audit --audit-level high --prod; Pop-Location
```

### Real R1 Pack Evaluation (Local Only)

```bash
make verify-real
```
(Runs `cli.profile`, `pytest tests_real/test_r1_real.py -v`, official `data/raw/evaluate.py` on `reports/R1_predictions_dev.csv`, `scripts/validate_submission.py`, and `scripts/verify_asof.py` against `RAW_DATA_DIR`.)

---

## Architecture and main components

```mermaid
flowchart LR
    Files[Raw Parquet + CSV Masters] --> Demand[demand.py: Hierarchical Rate + Weekday + Promo + Trend]
    Demand --> Filter[filter.py: Causal 2-State Log-Odds HMM]
    Filter --> Features[features.py + typology.py: Evidence + Phantom/Misplaced/Delisted]
    Features --> Rules[optimise.py: Unclipped Score + Delisted Decoy Demotion]
    Rules -->|Top-400 candidates| Learned[learned.py: Gated LightGBM + OOF Platt Calibrator]
    Learned --> Reasons[reasons.py: Template Reasons + Slot Fill to 20]
    Reasons --> CSV[submission/R1_predictions.csv]
    Reasons --> API[FastAPI Scoped Repository + Auth -> Next.js Web UI]
```

Responsibilities are separated and enforced by `import-linter` ([server/.importlinter](server/.importlinter)):
- **Interface:** `web/` (Next.js UI & `/api` proxy) and `server/app/routers/` (thin Pydantic-validated HTTP routes + `auth` / `daily_list`, forbidden from importing `repositories`).
- **Core logic:** `server/engine/` (pure deterministic causal demand, log-odds HMM filter, evidence, typology, optimiser, LightGBM/Platt learned re-ranker, closure math, impact math — imports nothing from `app/`, FastAPI, or SQLAlchemy) and `server/app/services/` (access, closure, daily-list orchestration).
- **Data and AI:** `server/app/repositories/` (`Scope`-enforced SQLAlchemy ORM repositories + read-only DuckDB Parquet reader) and `server/app/services/ingest/` (safe validated ingest pipeline) plus `server/migrations/` (Alembic migrations).
- **Tests:** `server/tests/` (unit, Hypothesis property tests, integration, causality, security, Participant Guide compliance) and `web/tests/`.

### Measured Scores (`dev labels, synthetic pack`)

| Variant | Evaluation Scope | `precision@20` [95% Store Cluster CI] | Row Recall | Episode Recall | Delisted Share |
|---|---|---:|---:|---:|---:|
| Official `baseline.py` (`N=7`) | Full dev window (1,183 store-days) | `0.3965` [0.3527, 0.4399] | `0.4051` | `0.1991` | `0.0520` |
| Phantom Radar Rules (Prompt 8) | Full dev window (1,183 store-days) | `0.4327` [0.3905, 0.4738] | `0.4421` | `0.2305` | `0.0038` |
| **Phantom Radar Learned (Prompt 9B)** | **Held-out 5-fold unseen-store CV (`>= 2026-07-26`, 507 store-days)** | **`0.5064`** [0.4523, 0.5649] | **`0.5043`** | **`0.3361`** | **`0.0005`** |
| Phantom Radar Learned (final dev export) | Full dev window (`evaluate.py`, 1,183 store-days, in-sample on dev stores) | `0.5872` (ceiling `0.8656`) | `0.5999` | `0.3351` | `0.0003` |

- **Score provenance note:** `0.5064` (`reports/learned_ranker_validation.json`) is the honest **out-of-sample 5-fold store-grouped + temporal CV** metric on unseen dev stores (`>= 2026-07-26`); `0.5872` (`reports/r1_dev_score.json`) evaluates `reports/R1_predictions_dev.csv` produced by the final deterministic `models/learned_ranker.json` (`seed=42`, trained on all 13 `dev_labelled` stores `<= 2026-09-02`) — strictly causal (`<= D - 1`) in features, but **in-sample on those 13 dev stores** (zero `test_hidden` labels are ever read).
- Rupee-impact arithmetic (`python -m cli.impact`, [docs/IMPACT.md](docs/IMPACT.md)): **INR 466,059/yr net** across 13 dev stores (`INR 896,268/yr net` scaled to 25 stores using out-of-sample `precision@20 = 0.5064`). Tracked catalog covers **800 packaged SKUs only** (excludes loose fresh produce, milk, or bread).

---

## AI usage

- **Coding Assistant:** Development of Phantom Radar (specifications, Python detection engine, evaluation harness, CLI tools, FastAPI security & repositories, Next.js skeleton UI, tests, documentation, and compliance/packaging scripts) was AI-assisted using **Google Antigravity** (agentic coding assistant), with architecture decisions, data contracts, security controls, and local verification reviewed by **Team Trailblazers, MLRIT Hyderabad**.
- **Runtime Models / External APIs:** **None.** Confirmed by AST scan across `server/` and `scripts/`, Phantom Radar makes **zero** runtime LLM, generative AI, or external network API calls. Its predictor combines a statistical Negative-Binomial/log-odds HMM detector with an offline deterministic **LightGBM + Platt scaling** model trained strictly on local `dev_truth.csv`.

---

## Pre-built code, templates, snippets and licences

- **Starter templates & fonts:** `web/` started from the `create-next-app` App Router + Tailwind template (MIT) using Google `Geist` / `Geist_Mono` fonts (`OFL-1.1`).
- **Complete dependency inventory:** Generated directly from `server/uv.lock` and `web/pnpm-lock.yaml` in [docs/THIRD_PARTY_LICENSES.md](docs/THIRD_PARTY_LICENSES.md).
- **Licences flagged for human review:** Runtime dependencies are permissive (`MIT`, `BSD-2/3-Clause`, `Apache-2.0`). Dev/optional packages include `hypothesis` / `axe-core` / `lightningcss` (`MPL-2.0`) and `@img/sharp-win32-x64` (`Apache-2.0 AND LGPL-3.0-or-later`). Confirm before external redistribution.

---

## Limitations and known issues

- **Synthetic dev labels & hidden test score:** All local evaluation metrics come from the synthetic R1 `dev_labelled` split; `test_hidden` performance is unknown to the team.
- **Organiser training gate (M31):** Confirm with the R1 organisers that training on public `dev_truth.csv` is allowed; setting `EngineConfig.ranker = "rules"` reverts cleanly to the zero-label statistical ranker.
- **Operational & architectural limits:** `misplaced` is inferred without physical shelf/RFID sensors (`is_hypothesis = True`). Store isolation is application-level (`Scope`) in Phase A (SQLite) until Phase B Postgres RLS. Login lockout and rate limiters are single-instance in-memory stores.
- **Tooling gaps on Windows dev host:** GNU `make` and `gitleaks` are not installed locally (`scripts/scan_secrets.py` provides local git-history scanning; `gitleaks` runs in GitHub Actions); Playwright E2E requires local Chromium setup (`make e2e`).

---

## Originality declaration

*(To be ticked, verified, and signed manually by the human team members before submission — the coding agent must not assert this on the team's behalf.)*

- [ ] All application code was written during this hackathon with the declared tools and AI coding assistant (`Google Antigravity`).
- [ ] No application code from past projects or other hackathons was used.
- [ ] No code was copied from another team.
- [ ] Third-party code is limited to the open-source libraries, fonts, and starter templates listed with licences in [docs/THIRD_PARTY_LICENSES.md](docs/THIRD_PARTY_LICENSES.md).

**Signed by Team Trailblazers, MLRIT Hyderabad:**
- Team Member Name(s): \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_
- Date: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_
