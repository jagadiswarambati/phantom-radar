"""Two-pass CLI runner for causal demand + baseline phantom detection."""

from __future__ import annotations

import argparse
from pathlib import Path

from alembic import command
from alembic.config import Config
from app.domain.models import Candidate, SourceKind
from app.repositories.sqlite import create_session_factory
from app.services.detection_service import run_detection_batch
from app.settings import get_database_url
from engine.config import EngineConfig


def _run_migrations(database_url: str) -> None:
    server_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(server_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(server_dir / "migrations"))
    cfg.set_main_option("sqlalchemy.url", database_url)
    command.upgrade(cfg, "head")


def run_detect_basic(
    *,
    database_url: str,
    parquet_dir: Path,
    samples_dir: Path,
    use_sample: bool = False,
    config: EngineConfig | None = None,
) -> tuple[SourceKind, list[Candidate]]:
    """Run two-pass causal demand + detection one store at a time and persist candidates."""
    _run_migrations(database_url)
    session_factory = create_session_factory(database_url)
    return run_detection_batch(
        session_factory,
        parquet_dir=parquet_dir,
        samples_dir=samples_dir,
        use_sample=use_sample,
        config=config,
    )


def main() -> int:
    """CLI entrypoint for running `detect_basic`."""
    parser = argparse.ArgumentParser(description="Run baseline phantom detection into candidates.")
    parser.add_argument(
        "--sample",
        action="store_true",
        help="Run against committed synthetic sample in data/samples/ (used in CI).",
    )
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parents[2]
    database_url = get_database_url()
    source_kind, candidates = run_detect_basic(
        database_url=database_url,
        parquet_dir=repo_root / "data" / "parquet",
        samples_dir=repo_root / "data" / "samples",
        use_sample=bool(args.sample),
    )
    print(f"detect_basic ({source_kind}): wrote {len(candidates):,} candidates.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
