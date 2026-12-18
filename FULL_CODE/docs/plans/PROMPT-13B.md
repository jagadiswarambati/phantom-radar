# PROMPT 13B Plan — Dataset Upload and Re-Run

1. Read existing ingest, security, jobs, and contract docs (`PROMPT-13B.md`).
2. Add `MAX_UPLOAD_MB` setting (`500` default) and `.env.example` / `README.md` / `.gitignore` coverage (`uploads/`).
3. Add Alembic migration `0005_datasets_and_runs` (`datasets`, `dataset_runs`, `dataset_run_results`), domain entities, ORM models, and admin-scoped `DatasetRepository`.
4. Extend `ingest/safety.py` (archive magic, row-char limit) and `ingest/pipeline.py` (`update_catalog: bool = True`, Parquet type check); reuse `ingest_file` & `schema_map.yaml` inside `DatasetService` (writing private immutable `DATA_DIR/uploads/<sha256>/`).
5. Implement streaming multipart parser (`MAX_UPLOAD_MB` pre-store abort + running SHA-256), pure-engine background execution (cold-start `low_evidence`, `local_scorer` when labels present else `accuracy unmeasured`), idempotent run caching, cancellation, and resumption.
6. Register `POST /v1/datasets`, `GET /v1/datasets`, `GET /v1/datasets/{id}`, `POST /v1/datasets/{id}/runs`, `GET /v1/runs/{id}`, `GET /v1/runs/{id}/lists`, `POST /v1/runs/{id}/cancel` (`ADMIN_ONLY`, CSRF+Origin) and refresh `docs/openapi.json`.
7. Document `docs/API.md` + `docs/DATASETS.md`, write `server/tests/integration/test_datasets.py` (separation, determinism, as-of truncation, hostile uploads, RBAC, git-ignore), and run full gates + `cli.submit --sample` checksum check.
