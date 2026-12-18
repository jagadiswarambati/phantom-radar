# Phantom Radar HTTP API (`/v1`)

> Canonical machine-readable schema: [docs/openapi.json](./openapi.json) (checked in CI via `scripts/export_openapi.py --check`).

---

## Security & Conventions

- **Deny-by-default policy:** Every endpoint is declared in `server/app/security/policy.py` with required roles, optional store scope, and CSRF enforcement.
- **Sessions & CSRF:** Cookie-backed opaque random sessions (SHA-256 hashed server-side). Mutating requests (`POST`/`PUT`/`PATCH`/`DELETE`) require a valid `Origin` header (`ALLOWED_ORIGINS`) plus `X-Requested-With`.
- **Uniform error envelope:** `{"detail": "..."}` (`ApiErrorResponseSchema`) across all error paths (`400`, `401`, `403`, `404`, `409`, `413`, `422`, `500`, `504`).
- **Strict validation:** Request and response schemas use `ConfigDict(extra="forbid")`, bounded pagination (`limit <= 200`, `offset >= 0`), and regex-validated identifiers.

---

## Endpoint Groups

| Group | Endpoints | Access |
|---|---|---|
| Health | `GET /healthz`, `GET /readyz` | Public (`204`, zero payload) |
| Auth & Access | `POST /v1/auth/login`, `/logout`, `/signup`, `/access-requests`, `/password-reset/confirm`, `GET /v1/auth/me` | Public / Session |
| Auth Admin | `POST /v1/auth/invites`, `/access-requests/{request_id}/approve`, `/deny`, `/password-reset/issue` | `admin` only |
| Daily Lists & Series | `GET /v1/stores`, `/v1/stores/{store_id}/daily-list`, `/v1/stores/{store_id}/candidates/{candidate_id}`, `/v1/stores/{store_id}/daily-list/export.csv`, `/v1/dates`, `/v1/lists`, `/v1/series`, `/v1/evidence` | Store-scoped authenticated roles |
| Verdicts & Closure | `GET /v1/stores/{store_id}/verdicts`, `POST /v1/stores/{store_id}/verdicts`, `POST /v1/stores/{store_id}/verdicts/{verdict_id}/undo` | Store-scoped authenticated roles |
| Analytics & Insights | `GET /v1/analytics/*`, `/v1/impact`, `POST /v1/impact/recalculate`, `GET /v1/model-lab/summary`, `/v1/insights/*` | Store-scoped / `hq_planner`+ |
| Admin & Jobs | `GET /v1/admin/users`, `/invites`, `/access-requests`, `/ingest-runs*`, `/config-versions`, `/audit`, `/data-health`, `/health`, `/jobs`, `/jobs/{job_id}`; `POST /v1/admin/uploads`, `/config-versions`, `/run-detect-now` | `admin` only |
| Datasets & Re-Runs (Product Path) | `POST /v1/datasets`, `GET /v1/datasets`, `GET /v1/datasets/{dataset_id}`, `POST /v1/datasets/{dataset_id}/runs`, `GET /v1/runs/{run_id}`, `GET /v1/runs/{run_id}/lists`, `POST /v1/runs/{run_id}/cancel` | `admin` only |

---

## Dataset & Re-Run Endpoints (Product Path)

1. `POST /v1/datasets`: Streaming `multipart/form-data` upload accepting `observations` (CSV or Parquet) plus optional `store_master`, `sku_master`, `promotion_calendar`, `holiday_calendar`, `labels` (`dev_truth` CSV format), and `name`. Enforces `MAX_UPLOAD_MB` while streaming before persisting under `DATA_DIR/uploads/<sha256>/`.
2. `GET /v1/datasets`: Paginated list of immutable dataset versions (`limit`, `offset`).
3. `GET /v1/datasets/{dataset_id}`: Dataset profile, metadata, validation report pointer, and run history.
4. `POST /v1/datasets/{dataset_id}/runs`: Starts or idempotently returns a finished run (`config_name`: `default|sensitive|strict`, `as_of_from`, `as_of_to`, `background`). Rejects concurrent active runs on the same dataset (`409 Conflict`).
5. `GET /v1/runs/{run_id}`: Returns run status (`queued|running|done|failed|cancelled`), `progress`, `result_hash`, `accuracy_status` (`measured` or `accuracy unmeasured`), and `precision_at_20` (always `null` when `accuracy unmeasured`).
6. `GET /v1/runs/{run_id}/lists?date=&store_id=`: Paginated ranked alerts (`scored`) and cold-start placeholders (`low_evidence`) keyed strictly by `run_id`.
7. `POST /v1/runs/{run_id}/cancel`: Stops a `queued` or `running` dataset run cleanly between store steps.
