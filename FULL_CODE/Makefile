.PHONY: setup setup-server setup-web dev \
	lint lint-server lint-web \
	typecheck typecheck-server typecheck-web \
	test test-server test-web \
	e2e audit audit-server audit-web \
	compliance compliance-forbidden compliance-hygiene compliance-secrets compliance-contrast \
	ci ci-full \
	profile migrate ingest detect seed-synthetic seed-real train impact submit submit-sample export-snapshot verify-asof-sample verify-real backtest

setup: setup-server setup-web

setup-server:
	cd server && uv sync --locked

setup-web:
	cd web && pnpm install --frozen-lockfile

dev:
	@echo "Starting API on :8000 and web on :3000..."
	@bash -c 'trap "kill 0" EXIT; (cd server && uv run uvicorn app.main:app --reload --port 8000) & (cd web && pnpm dev --port 3000) & wait'

lint: lint-server lint-web

lint-server:
	cd server && uv run ruff check . ../scripts && uv run ruff format --check . ../scripts && uv run lint-imports && uv run python ../scripts/check_ci.py && uv run python ../scripts/export_openapi.py --check

lint-web:
	cd web && pnpm lint && pnpm exec prettier --check .

typecheck: typecheck-server typecheck-web

typecheck-server:
	cd server && uv run mypy app cli engine tests

typecheck-web:
	cd web && pnpm exec next typegen && pnpm exec tsc --noEmit

test: test-server test-web

test-server:
	cd server && uv run pytest

test-web:
	cd web && pnpm test

e2e:
	cd web && NEXT_PUBLIC_DATA_SOURCE=snapshot NEXT_DIST_DIR=.next pnpm build && NEXT_PUBLIC_DATA_SOURCE=api NEXT_DIST_DIR=.next-api pnpm build && NEXT_PUBLIC_DATA_SOURCE=snapshot PLAYWRIGHT_WITH_API=1 CI=1 pnpm exec playwright test

audit: audit-server audit-web

audit-server:
	cd server && uv run pip-audit

audit-web:
	cd web && pnpm audit --audit-level high --prod

compliance-forbidden:
	cd server && uv run python ../scripts/check_forbidden_constructs.py

compliance-hygiene:
	cd server && uv run python ../scripts/check_repo_hygiene.py

compliance-secrets:
	cd server && uv run python ../scripts/scan_secrets.py

compliance-contrast:
	cd server && uv run python ../scripts/check_contrast.py

compliance: compliance-forbidden compliance-hygiene compliance-secrets compliance-contrast

ci: lint typecheck test audit compliance

ci-full: ci e2e

# --- Stubs for later prompts (must fail non-zero until implemented) ---

profile:
	cd server && uv run python -m cli.profile

migrate:
	cd server && uv run alembic upgrade head

ingest:
	cd server && uv run python -m cli.ingest

detect:
	cd server && uv run python -m cli.detect

export-snapshot:
	cd server && uv run python -m cli.export_snapshot

seed-synthetic:
	cd server && uv run python -m cli.seed_synthetic

seed-real:
	cd server && uv run python -m cli.seed_real

train:
	cd server && uv run python -m cli.train

impact:
	cd server && uv run python -m cli.impact

submit:
	cd server && uv run python -m cli.submit

submit-sample:
	cd server && uv run python -m cli.submit --sample

verify-asof-sample:
	cd server && uv run python ../scripts/verify_asof.py --sample

verify-real:
	cd server && uv run python -m cli.profile && uv run pytest tests_real/test_r1_real.py -v && uv run python ../data/raw/evaluate.py --submission ../reports/R1_predictions_dev.csv --truth ../data/raw/data/dev_truth.csv --out ../reports/r1_dev_score.json && uv run python ../scripts/validate_submission.py ../submission/R1_predictions.csv --store-master ../data/raw/data/store_master.csv && uv run python ../scripts/verify_asof.py

backtest:
	cd server && uv run python -m cli.backtest
