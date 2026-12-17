"""CLI runner for the Prompt 4B causal baseline detector (`detect_basic`)."""

from __future__ import annotations

import argparse
import csv
import uuid
from datetime import UTC, date, datetime
from pathlib import Path

import duckdb
import numpy as np
from alembic import command
from alembic.config import Config
from app.domain.models import (
    Candidate,
    CandidateScopeFlag,
    CandidateType,
    Sku,
    SourceKind,
    Store,
)
from app.repositories.sqlite import SQLAlchemySystemMetadataRepository, create_session_factory
from app.settings import get_database_url
from engine.baseline import BaselineConfig, score_store_matrix


def _run_migrations(database_url: str) -> None:
    server_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(server_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(server_dir / "migrations"))
    cfg.set_main_option("sqlalchemy.url", database_url)
    command.upgrade(cfg, "head")


def _load_sample_catalog(
    samples_dir: Path,
    meta_repo: SQLAlchemySystemMetadataRepository,
    now: datetime,
) -> None:
    stores: list[Store] = []
    with (samples_dir / "stores_sample.csv").open("r", encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            stores.append(
                Store(
                    store_id=row["store_id"],
                    name=row["name"],
                    store_format=row["store_format"],
                    region=row["region"],
                    timezone=row["timezone"],
                    source=SourceKind.SYNTHETIC,
                    created_at=now,
                )
            )
    skus: list[Sku] = []
    with (samples_dir / "skus_sample.csv").open("r", encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            skus.append(
                Sku(
                    sku_id=row["sku_id"],
                    name=row["name"],
                    category=row["category"] or None,
                    unit_price=float(row["unit_price"]) if row["unit_price"] else None,
                    unit_margin=float(row["unit_margin"]) if row["unit_margin"] else None,
                    source=SourceKind.SYNTHETIC,
                    created_at=now,
                )
            )
    meta_repo.upsert_stores_and_skus(stores, skus)


def run_detect_basic(
    *,
    database_url: str,
    parquet_dir: Path,
    samples_dir: Path,
    use_sample: bool = False,
    config: BaselineConfig | None = None,
) -> tuple[SourceKind, list[Candidate]]:
    """Run baseline detection store-by-store and persist candidates to the app DB."""
    _run_migrations(database_url)
    session_factory = create_session_factory(database_url)
    meta_repo = SQLAlchemySystemMetadataRepository(session_factory)
    now = datetime.now(UTC)

    con = duckdb.connect(":memory:")
    try:
        if use_sample:
            _load_sample_catalog(samples_dir, meta_repo, now)
            sample_csv = samples_dir / "observations_sample.csv"
            if not sample_csv.is_file():
                raise FileNotFoundError(f"Sample dataset not found: {sample_csv}")
            rel = con.read_csv(str(sample_csv), header=True)
            rel.create_view("obs_source")
            source_kind = SourceKind.SYNTHETIC
        else:
            real_files = sorted(
                p
                for p in parquet_dir.glob("observations_*.parquet")
                if p.is_file() and p.name != "observations_synthetic.parquet"
            )
            syn_file = parquet_dir / "observations_synthetic.parquet"
            if real_files:
                file_list = [str(p) for p in real_files]
                source_kind = SourceKind.REAL
            elif syn_file.is_file():
                file_list = [str(syn_file)]
                source_kind = SourceKind.SYNTHETIC
            else:
                raise FileNotFoundError(
                    f"No Parquet observations found in {parquet_dir}. "
                    "Run seed-synthetic or seed-real first."
                )
            con.read_parquet(file_list).create_view("obs_source")

        store_rows = con.execute(
            "SELECT DISTINCT store_id FROM obs_source ORDER BY store_id"
        ).fetchall()
        store_ids = [str(r[0]) for r in store_rows]
        date_rows = con.execute(
            "SELECT DISTINCT CAST(date AS DATE) AS d FROM obs_source ORDER BY d"
        ).fetchall()
        dates: list[date] = [r[0] for r in date_rows]
        sku_rows = con.execute("SELECT DISTINCT sku_id FROM obs_source ORDER BY sku_id").fetchall()
        sku_ids = [str(r[0]) for r in sku_rows]

        date_idx = {d: i for i, d in enumerate(dates)}
        sku_idx = {s: i for i, s in enumerate(sku_ids)}
        n_skus = len(sku_ids)
        n_days = len(dates)

        all_candidates: list[Candidate] = []
        for sid in store_ids:
            units_sold = np.full((n_skus, n_days), np.nan, dtype=np.float64)
            on_hand = np.full((n_skus, n_days), np.nan, dtype=np.float64)
            recorded = np.zeros((n_skus, n_days), dtype=bool)

            rows = con.execute(
                "SELECT CAST(date AS DATE), sku_id, units_sold, on_hand "
                "FROM obs_source WHERE store_id = ?",
                [sid],
            ).fetchall()
            for obs_date, sku_id, sales_val, stock_val in rows:
                k_i = sku_idx[str(sku_id)]
                d_i = date_idx[obs_date]
                recorded[k_i, d_i] = True
                if sales_val is not None:
                    units_sold[k_i, d_i] = float(sales_val)
                if stock_val is not None:
                    on_hand[k_i, d_i] = float(stock_val)

            store_cands = score_store_matrix(
                store_id=sid,
                dates=dates,
                sku_ids=sku_ids,
                units_sold=units_sold,
                on_hand=on_hand,
                recorded=recorded,
                config=config,
            )
            for cand in store_cands:
                all_candidates.append(
                    Candidate(
                        candidate_id=f"cand_{uuid.uuid4().hex[:16]}",
                        candidate_date=cand.candidate_date,
                        store_id=cand.store_id,
                        sku_id=cand.sku_id,
                        score=cand.score,
                        candidate_type=CandidateType(cand.candidate_type),
                        reason=cand.reason,
                        evidence={
                            "rank": cand.rank,
                            "silent_days": cand.silent_days,
                            "expected_daily": cand.expected_daily,
                            "expected_lost_units": cand.expected_lost_units,
                            "last_on_hand": cand.last_on_hand,
                        },
                        onset_earliest=None,
                        onset_most_likely=None,
                        cause_hypotheses=[],
                        scope_flag=CandidateScopeFlag(cand.scope_flag),
                        source=source_kind,
                        created_at=now,
                    )
                )
    finally:
        con.close()

    meta_repo.replace_candidates_for_source(str(source_kind), all_candidates)
    return source_kind, all_candidates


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
