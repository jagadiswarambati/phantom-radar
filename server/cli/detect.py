"""Incremental, lock-safe daily detection CLI (`python -m cli.detect`)."""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from datetime import date
from pathlib import Path

from alembic import command
from alembic.config import Config
from app.repositories.base import StoreLockBusyError
from app.repositories.sqlite import create_session_factory
from app.services.detection_service import (
    DetectionRunOutcome,
    JobTimeoutError,
    run_incremental_detection,
)
from app.settings import get_database_url
from engine.config import EngineConfig


def _run_migrations(database_url: str) -> None:
    server_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(server_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(server_dir / "migrations"))
    cfg.set_main_option("sqlalchemy.url", database_url)
    command.upgrade(cfg, "head")


def run_detect_cli(
    *,
    database_url: str,
    parquet_dir: Path,
    samples_dir: Path,
    use_sample: bool = False,
    target_date: date | None = None,
    store_id: str | None = None,
    timeout_seconds: float | None = 120.0,
    idempotency_key: str | None = None,
    config: EngineConfig | None = None,
) -> DetectionRunOutcome:
    """Migrate DB, load saved filter state, apply new day(s), write candidates & chart series."""
    _run_migrations(database_url)
    sf = create_session_factory(database_url)
    return run_incremental_detection(
        sf,
        parquet_dir=parquet_dir,
        samples_dir=samples_dir,
        use_sample=use_sample,
        target_date=target_date,
        only_store_id=store_id,
        config=config,
        actor_user_id="cli_detect",
        idempotency_key=idempotency_key,
        timeout_seconds=timeout_seconds,
    )


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m cli.detect",
        description="Load saved filter state, apply new day(s), write candidates and chart series.",
    )
    parser.add_argument(
        "--sample",
        action="store_true",
        help="Run against committed synthetic sample in data/samples/.",
    )
    parser.add_argument(
        "--target-date",
        type=date.fromisoformat,
        default=None,
        help="Causal YYYY-MM-DD morning list date (uses only <= target-date records).",
    )
    parser.add_argument(
        "--store-id",
        type=str,
        default=None,
        help="Optional single store_id to process.",
    )
    parser.add_argument(
        "--timeout-seconds",
        type=float,
        default=120.0,
        help="Maximum execution time in seconds before cleanly checkpointing timeout.",
    )
    parser.add_argument(
        "--idempotency-key",
        type=str,
        default=None,
        help="Optional job idempotency key for checkpointed resume/replay.",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for `make detect`."""
    args = _build_parser().parse_args(list(argv) if argv is not None else None)
    repo_root = Path(__file__).resolve().parents[2]
    try:
        out = run_detect_cli(
            database_url=get_database_url(),
            parquet_dir=repo_root / "data" / "parquet",
            samples_dir=repo_root / "data" / "samples",
            use_sample=bool(args.sample),
            target_date=args.target_date,
            store_id=args.store_id,
            timeout_seconds=float(args.timeout_seconds),
            idempotency_key=args.idempotency_key,
        )
    except (FileNotFoundError, ValueError, StoreLockBusyError, JobTimeoutError) as exc:
        print(f"Detect error: {exc}", file=sys.stderr)
        return 1

    print(
        f"Detect job={out.job_id} status={out.status} source={out.source} "
        f"candidates={out.candidates_written} chart_points={out.chart_points_written} "
        f"completed={len(out.stores_completed)} skipped={len(out.stores_skipped)}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
