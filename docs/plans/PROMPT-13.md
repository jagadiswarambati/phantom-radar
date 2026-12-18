# PROMPT 13 Plan — Jobs and Feedback Loop

1. Record plan in `docs/plans/PROMPT-13.md` and inspect existing CLIs, services, and closure code.
2. Add `JobRun` & `StoreJobLock` domain models, ORM tables, repo methods, and migration `0004_job_runs`.
3. Add role-seniority verdict conflict resolution (`ADMIN > HQ_PLANNER > REGIONAL_ANALYST > STORE_MANAGER`) preserving full append-only verdict history in `closure_service.py` and `sqlite.py`.
4. Implement incremental/resumable/idempotent detection (`detection_service.py` & `job_service.py`) loading saved `filter_state`, applying new day(s), writing `candidates` + `chart_series`, and honoring verdict resets.
5. Add `server/cli/ingest.py` and `server/cli/detect.py`, verify `backtest.py` and `export_snapshot.py`, and add `Makefile` CLI targets.
6. Wire background `run-now` + `GET /v1/admin/jobs*` with per-store lock, timeout, policy registration, and OpenAPI export.
7. Add `server/tests/integration/test_jobs.py` (idempotency, mid-run recovery, lock/timeout, role-seniority conflict, 3-day simulation) and run gates.
