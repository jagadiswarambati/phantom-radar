# PROMPT 14 Plan — Logging and Health Counters

1. Read existing app middlewares, admin endpoints, auth handlers, job service, and security tests.
2. Add `server/app/logging.py` with structured JSON formatter, request-id contextvar, secret/PII redaction & scanning helpers, and in-memory telemetry counters (`requests`, `failures`, `job_durations`, `auth_failures`).
3. Wire `RequestLoggingMiddleware` into `server/app/main.py` (outermost middleware so all requests including auth/401/403/500 are counted and logged with `X-Request-ID`, zero secret leakage) and record auth failure events (`login`/`signup`/`session` denials) and job durations.
4. Add `GET /v1/admin/health` (`ADMIN_ONLY` in `policy.py`, schema in `routers/admin.py`, summary in `AdminService`) returning `requests`, `failures`, `job_durations`, `quarantine_rate`, and `auth_failures`.
5. Update `docs/API.md` and regenerate `docs/openapi.json`.
6. Write `server/tests/security/test_logscan.py` (validating log secret-pattern scanner across auth, uploads, errors, and admin health) and run `pytest -k logscan` + full local CI gates.
