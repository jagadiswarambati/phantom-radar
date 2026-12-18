# Prompt 12 Plan — Versioned, Scoped FastAPI API (`/v1`)

1. Audit existing routes (`auth`, `daily_list`, `read_api`, `analytics`) and keep all web contracts intact.
2. Add unified allow-listed `ApiErrorResponse` error handlers (`HTTPException` + `RequestValidationError` + 500) in `app/main.py` + `/readyz` (204/503, no data).
3. Enforce strict `extra="forbid"` schemas, response allow-lists, and bounded pagination (`limit <= 200`, `offset >= 0`) across all routers.
4. Upgrade `/v1/stores/{store_id}/daily-list` with `objective`, `limit <= 20`, and stable deterministic ordering; add `/v1/stores/{store_id}/candidates/{candidate_id}`.
5. Add `/v1/stores/{store_id}/verdicts` (`POST` single-transaction verdict + phantom-only adjustment/filter-reset/reorder + audit, `GET` list, `POST .../undo`) & CSV export with formula neutralization.
6. Add `/v1/impact` (`GET`, `POST /recalculate`), `/v1/model-lab/summary`, and `/v1/insights/*` (`systemic-queue`, `blind-spots`, `stores/{store_id}/health`, `stores/{store_id}/fix-cards`).
7. Add `/v1/admin/*` (`users`, `invites`, `access-requests`, `uploads`, `ingest-runs`, `quarantine`, `config-versions`, `audit`, `data-health`, `run-detect-now`) guarded by `ADMIN` + CSRF + `ROUTE_POLICIES`.
8. Export deterministic OpenAPI schema to `docs/openapi.json` via `scripts/export_openapi.py` and wire `--check` into `Makefile` (`lint-server`).
9. Add `server/tests/integration/test_api_*.py` testing no session, wrong role, wrong store, malformed body, oversize body, and unknown field for every endpoint; run full CI gate.
