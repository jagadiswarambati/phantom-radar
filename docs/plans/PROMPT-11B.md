# Plan: PROMPT 11B — Participant Guide compliance sweep (check-first)

1. Run check-first audit across git history (`scan_secrets.py`), git tracked files, CORS/headers/debug settings, router inputs, SQL patterns, unsafe constructs, and carried-over code markers.
2. Add `scripts/scan_secrets.py`, `scripts/check_forbidden_constructs.py`, `scripts/check_repo_hygiene.py`, updating `Makefile`, `CI.md`, `.github/workflows/ci.yml`.
3. Fix only failing compliance checks:
   - Production-mode startup enforcement (`APP_ENV=production` rejects debug/reload, weak `SESSION_SECRET`, HTTP cookies, wildcard/bad CORS) + CORS middleware strictly from `ALLOWED_ORIGINS` + sanitized error handlers.
   - Strict router path/query validators (`store_id`, `request_id`) and SQL/path-safety audit + Web security headers (`web/next.config.ts`).
   - Synchronize `.env.example` with `server/app/settings.py` (including `SESSION_IDLE_MINUTES`, `SESSION_ABSOLUTE_HOURS`, `REQUEST_MAX_BODY_BYTES`).
   - Update `README.md` with all Slide 12 sections + human-signable Originality Checklist, and generate `docs/THIRD_PARTY_LICENSES.md`.
4. Add `server/tests/security/test_compliance.py` (all routes authz check, CORS check, prod-config refusal, hostile inputs, no-web-framework engine run).
5. Fill `docs/COMPLIANCE.md` (R1–R16 + Human actions), run full local gate (`ruff`, `lint-imports`, `check_ci`, `mypy`, `pytest`, `web` checks, compliance scripts, `submit-sample`, audits).


