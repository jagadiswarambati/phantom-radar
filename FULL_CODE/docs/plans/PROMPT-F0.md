# Plan: PROMPT F0 — Minimal working frontend prototype in one go

## T0 Discovery Summary
- **Auth & CSRF:** `server/app/routers/auth.py` implements `/v1/auth/{login,logout,signup,access-requests,me,invites,password-reset/*}` issuing 256-bit `HttpOnly` `pr_session` cookies; mutating calls require `Origin` in `ALLOWED_ORIGINS` + header `X-Requested-With` (or `X-CSRF-Token`) via `policy.py`.
- **Existing Endpoints:** `/healthz`, `/v1/stores`, `/v1/stores/{store_id}/daily-list` (DB-backed skeleton; missing `/v1/dates`, `/v1/lists`, `/v1/series`, `/v1/evidence`).
- **Data Locations:** `data/raw/data/` holds `daily_sales_inventory.parquet`, `store_master.csv`, `sku_master.csv`, `dev_truth.csv`; `reports/R1_predictions_dev.csv`, `submission/R1_predictions.csv`, `reports/r1_dev_score.json`; CI samples live in `data/samples/`.
- **Web Folder:** Next.js 16.5.2 + React 19 + Tailwind 4 + Vitest 5 + Playwright 1.66 + `/api/:path*` proxy in `web/next.config.ts`.

## Execution Steps
1. Extend `Settings` (`.env.example` synced), build read-only repository/service/router endpoints (`GET /v1/stores`, `/v1/dates`, `/v1/lists`, `/v1/series`, `/v1/evidence`) under `policy.py` + `tests/integration/test_read_api.py`.
2. Add `server/cli/export_snapshot.py`, export `web/public/demo/snapshot.json` (<5 MB) + committed `web/tests/fixtures/snapshot.sample.json`.
3. Install `zod` & `echarts` in `web/`, add `tokens.ts`, bright theme, fonts, `components/ui`, zod-validated `lib/data` (`apiSource` + `snapshotSource`), CSP & `/api` proxy in `next.config.ts`.
4. Build `/`, `/login`, `/signup`, `/app`, `/app/sku`, `/app/about`, AuthGuard, and demo banner.
5. Capture `1440x900` and `390x844` screenshots in `reports/screens/`.
6. Add Vitest, Playwright snapshot E2E (`ci.yml`), `scripts/check_contrast.py`, `docs/RUN_DEMO.md`, `docs/FRONTEND.md`; run full gate.
