"""Idempotent raw retail dataset ingest CLI (`python -m cli.ingest`)."""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from pathlib import Path

from alembic import command
from alembic.config import Config
from app.domain.models import SourceKind
from app.repositories.sqlite import (
    SQLAlchemyAuditRepository,
    SQLAlchemySystemMetadataRepository,
    create_session_factory,
)
from app.services.ingest import IngestOutcome, QualityGateError, UploadSafetyError, ingest_file
from app.settings import get_database_url, get_raw_data_dir, resolve_r1_data_dir, resolve_repo_path


def _run_migrations(database_url: str) -> None:
    server_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(server_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(server_dir / "migrations"))
    cfg.set_main_option("sqlalchemy.url", database_url)
    command.upgrade(cfg, "head")


def run_ingest_cli(
    *,
    file_path: Path,
    database_url: str,
    raw_store_dir: Path,
    parquet_dir: Path,
    reports_dir: Path,
    source_kind: SourceKind = SourceKind.REAL,
    override_gates: bool = False,
) -> IngestOutcome:
    """Migrate DB if needed and execute the safe, idempotent ingest pipeline."""
    _run_migrations(database_url)
    sf = create_session_factory(database_url)
    meta_repo = SQLAlchemySystemMetadataRepository(sf)
    audit_repo = SQLAlchemyAuditRepository(sf)
    return ingest_file(
        file_path,
        metadata_repo=meta_repo,
        audit_repo=audit_repo,
        raw_store_dir=raw_store_dir,
        parquet_dir=parquet_dir,
        reports_dir=reports_dir,
        source_kind=source_kind,
        admin_override=override_gates,
        override_actor_user_id="cli_ingest" if override_gates else None,
    )


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m cli.ingest",
        description="Safely archive, validate, quarantine, and write canonical Parquet.",
    )
    parser.add_argument(
        "--file",
        type=Path,
        default=None,
        help="Path to raw CSV/TSV/Parquet file (defaults to RAW_DATA_DIR observations).",
    )
    parser.add_argument(
        "--sample",
        action="store_true",
        help="Ingest the committed CI sample observations_sample.csv safely.",
    )
    parser.add_argument(
        "--source",
        choices=["real", "synthetic"],
        default=None,
        help="Source label (`real` or `synthetic`). Defaults to synthetic with --sample.",
    )
    parser.add_argument(
        "--override-gates",
        action="store_true",
        help="Allow ingest to proceed past quarantine/missing-day quality thresholds.",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for `make ingest`."""
    args = _build_parser().parse_args(list(argv) if argv is not None else None)
    if args.file is not None:
        target = args.file.resolve()
    elif args.sample:
        target = resolve_repo_path("./data/samples/observations_sample.csv")
    else:
        raw_dir = resolve_r1_data_dir(resolve_repo_path(get_raw_data_dir()))
        pq_cand = raw_dir / "daily_sales_inventory.parquet"
        csv_cand = raw_dir / "daily_sales_inventory.csv"
        target = pq_cand if pq_cand.is_file() else csv_cand

    source_kind = (
        SourceKind(args.source)
        if args.source is not None
        else (SourceKind.SYNTHETIC if args.sample else SourceKind.REAL)
    )
    repo_root = Path(__file__).resolve().parents[2]
    try:
        out = run_ingest_cli(
            file_path=target,
            database_url=get_database_url(),
            raw_store_dir=repo_root / "data" / "raw_store",
            parquet_dir=repo_root / "data" / "parquet",
            reports_dir=repo_root / "reports",
            source_kind=source_kind,
            override_gates=bool(args.override_gates),
        )
    except (FileNotFoundError, QualityGateError, UploadSafetyError) as exc:
        print(f"Ingest error: {exc}", file=sys.stderr)
        return 1

    print(
        f"Ingest run {out.run_id} status={out.status} "
        f"rows_in={out.rows_in} rows_out={out.rows_out} quarantined={out.rows_quarantined} "
        f"sha256={out.file_sha256[:12]}..."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
