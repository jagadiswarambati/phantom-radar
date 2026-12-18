# Plan: PROMPT F1 — Analytics page, dark theme & landing page (additive)

1. T0: Snapshot `git status --short` (`docs/plans/PROMPT-F1-baseline.txt`), hash `submission/R1_predictions.csv` & `reports/r1_dev_score.json`, and run baseline gate.
2. T1: Add `analytics_repository.py`, `analytics_service.py`, `routers/analytics.py` (`GET /v1/analytics/{overview,store,chain}`), `policy.py` + `main.py` registration, mtime-cached DuckDB store-day cache, and `tests/integration/test_analytics_api.py`.
3. T2: Extend `cli/export_snapshot.py` additively with optional `analytics` section (`stores=25`? no keep `stores` parameterized + export all predictions overview/store/chain cleanly under 5MB); regenerate real `snapshot.json` and `snapshot.sample.json`; extend `DataSource` & zod schemas.
4. T4: Add Light + Dark CSS variables & Tailwind theme (`theme` cookie read SSR in `layout.tsx`, zero flash/inline script), Light/Dark ECharts themes, extend `scripts/check_contrast.py` to test both themes.
5. T3/T5/T6: Add `web/components/brand/Logo.tsx` & `web/app/icon.svg`, rebuild `/` landing page, build `/app/analytics` + drill-down (`/app/analytics/[store]` + inline store selector), polish `AppShell.tsx` & list strength chip.
6. T7–T11: Hardened responsive styles, Vitest + Playwright across 7 viewports x 2 themes (`reports/screens/`), update `ci.yml`, `docs/FRONTEND.md`, `docs/RUN_DEMO.md`, run non-disturbance proof & full gate.
