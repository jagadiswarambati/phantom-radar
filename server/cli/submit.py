"""CLI entrypoint (`make submit`) writing `reports/submission.csv` and scoring it."""

from __future__ import annotations

import argparse
import csv
import subprocess
import sys
from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import duckdb
import yaml
from app.domain.models import Candidate
from app.domain.scope import Role, Scope
from app.repositories.sqlite import (
    SQLAlchemyStoreRepository,
    SQLAlchemySystemMetadataRepository,
    create_session_factory,
)
from app.settings import get_database_url
from engine.evaluation.local_scorer import (
    EvaluationResult,
    build_prediction_map,
    evaluate_predictions,
)

from cli.detect_basic import run_detect_basic

CSV_FORMULA_PREFIXES = ("=", "+", "-", "@")


@dataclass(frozen=True)
class SubmissionColumn:
    """One configured export column mapping internal candidate field -> CSV header."""

    field: str
    header: str


@dataclass(frozen=True)
class SubmissionFormat:
    """Configurable submission export schema loaded from `submission_format.yaml`."""

    status: str
    max_per_store_day: int
    date_format: str
    neutralize_csv_formulas: bool
    columns: tuple[SubmissionColumn, ...]


def load_submission_format(path: Path | None = None) -> SubmissionFormat:
    """Load `server/config/submission_format.yaml`."""
    config_path = (
        path
        if path is not None
        else Path(__file__).resolve().parents[1] / "config" / "submission_format.yaml"
    )
    raw = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    cols = tuple(
        SubmissionColumn(field=str(item["field"]), header=str(item["header"]))
        for item in raw["columns"]
    )
    return SubmissionFormat(
        status=str(raw.get("status", "provisional")),
        max_per_store_day=int(raw.get("max_per_store_day", 20)),
        date_format=str(raw.get("date_format", "%Y-%m-%d")),
        neutralize_csv_formulas=bool(raw.get("neutralize_csv_formulas", True)),
        columns=cols,
    )


def _neutralize_csv_cell(value: str) -> str:
    if value.startswith(CSV_FORMULA_PREFIXES):
        return "'" + value
    return value


def export_submission_csv(
    candidates: list[Candidate],
    output_path: Path,
    fmt: SubmissionFormat,
) -> int:
    """Write ranked candidates (at most `fmt.max_per_store_day` per store-day) to CSV."""
    grouped: dict[tuple[date, str], list[Candidate]] = defaultdict(list)
    for cand in candidates:
        grouped[(cand.candidate_date, cand.store_id)].append(cand)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    total_written = 0
    with output_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow([col.header for col in fmt.columns])

        for (day, _store_id), items in sorted(grouped.items()):
            ranked = sorted(items, key=lambda c: (-c.score, c.sku_id))[: fmt.max_per_store_day]
            for rank_num, cand in enumerate(ranked, start=1):
                field_values: dict[str, str] = {
                    "date": day.strftime(fmt.date_format),
                    "store_id": cand.store_id,
                    "sku_id": cand.sku_id,
                    "rank": str(rank_num),
                    "confidence": f"{cand.score:.6f}",
                    "reason": cand.reason,
                    "type": str(cand.candidate_type),
                }
                row_out: list[str] = []
                for col in fmt.columns:
                    raw_val = field_values[col.field]
                    if fmt.neutralize_csv_formulas and col.field in {
                        "store_id",
                        "sku_id",
                        "reason",
                        "type",
                    }:
                        raw_val = _neutralize_csv_cell(raw_val)
                    row_out.append(raw_val)
                writer.writerow(row_out)
                total_written += 1
    return total_written


def _load_truth_positives(
    *,
    parquet_dir: Path,
    samples_dir: Path,
    use_sample: bool,
) -> dict[tuple[date, str], set[str]]:
    truth_map: dict[tuple[date, str], set[str]] = defaultdict(set)
    if use_sample:
        truth_csv = samples_dir / "truth_sample.csv"
        if not truth_csv.is_file():
            return {}
        with truth_csv.open("r", encoding="utf-8", newline="") as handle:
            for row in csv.DictReader(handle):
                if row["is_phantom"] in {"1", "true", "True"}:
                    truth_map[(date.fromisoformat(row["date"]), row["store_id"])].add(row["sku_id"])
        return dict(truth_map)

    truth_parquet = parquet_dir / "synthetic_truth.parquet"
    if not truth_parquet.is_file():
        return {}
    con = duckdb.connect(":memory:")
    try:
        rows = con.execute(
            "SELECT CAST(date AS DATE), store_id, sku_id "
            "FROM read_parquet(?) WHERE is_phantom = TRUE",
            [str(truth_parquet)],
        ).fetchall()
        for obs_date, store_id, sku_id in rows:
            truth_map[(obs_date, str(store_id))].add(str(sku_id))
    finally:
        con.close()
    return dict(truth_map)


def run_submit(
    *,
    database_url: str,
    raw_dir: Path,
    parquet_dir: Path,
    samples_dir: Path,
    output_path: Path,
    use_sample: bool = False,
    format_path: Path | None = None,
) -> tuple[int, EvaluationResult | None, str]:
    """Generate submission CSV and score with `data/raw/evaluate.py` or `local_scorer.py`."""
    fmt = load_submission_format(format_path)
    source_kind, candidates = run_detect_basic(
        database_url=database_url,
        parquet_dir=parquet_dir,
        samples_dir=samples_dir,
        use_sample=use_sample,
    )

    # Read back through scoped repository to verify DB persistence + scoping end-to-end
    session_factory = create_session_factory(database_url)
    meta_repo = SQLAlchemySystemMetadataRepository(session_factory)
    store_repo = SQLAlchemyStoreRepository(session_factory)
    all_stores = frozenset(meta_repo.list_all_store_ids())
    cli_scope = Scope(user_id="cli-submit", role=Role.ADMIN, allowed_store_ids=all_stores)
    persisted = store_repo.list_candidates(cli_scope)
    if not persisted:
        persisted = candidates

    rows_written = export_submission_csv(persisted, output_path, fmt)

    official_eval = raw_dir / "evaluate.py"
    if official_eval.is_file() and not use_sample:
        proc = subprocess.run(  # noqa: S603
            [sys.executable, str(official_eval), str(output_path)],
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"Official evaluate.py failed ({proc.returncode}): {proc.stderr}")
        return rows_written, None, proc.stdout.strip()

    positives = _load_truth_positives(
        parquet_dir=parquet_dir,
        samples_dir=samples_dir,
        use_sample=use_sample,
    )
    pred_tuples = [(c.candidate_date, c.store_id, c.sku_id) for c in persisted]
    pred_map = build_prediction_map(pred_tuples)
    # Trim predictions per store-day to budget k in deterministic rank order
    grouped_cands: dict[tuple[date, str], list[Candidate]] = defaultdict(list)
    for c in persisted:
        grouped_cands[(c.candidate_date, c.store_id)].append(c)
    trimmed_preds: dict[tuple[date, str], list[str]] = {
        key: [
            item.sku_id
            for item in sorted(items, key=lambda x: (-x.score, x.sku_id))[: fmt.max_per_store_day]
        ]
        for key, items in grouped_cands.items()
    }
    _ = pred_map
    eval_result = evaluate_predictions(
        predictions_by_store_day=trimmed_preds,
        positives_by_store_day=positives,
        k=fmt.max_per_store_day,
        source_label=str(source_kind),
    )
    scorer_summary = (
        f"[local_scorer ({eval_result.source_label}, format={fmt.status})] "
        f"precision@{eval_result.k}={eval_result.precision_at_k:.4f} "
        f"recall={eval_result.recall:.4f} "
        f"tp={eval_result.true_positives}/{eval_result.total_ground_truth_positives} "
        f"store_days={eval_result.store_days_evaluated}"
    )
    return rows_written, eval_result, scorer_summary


def main() -> int:
    """CLI entrypoint for `make submit` and `make submit-sample`."""
    parser = argparse.ArgumentParser(description="Export submission CSV and run scorer.")
    parser.add_argument(
        "--sample",
        action="store_true",
        help="Generate and score submission against committed synthetic sample in data/samples/.",
    )
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parents[2]
    database_url = get_database_url()
    output_path = repo_root / "reports" / "submission.csv"

    rows_written, _result, scorer_msg = run_submit(
        database_url=database_url,
        raw_dir=repo_root / "data" / "raw",
        parquet_dir=repo_root / "data" / "parquet",
        samples_dir=repo_root / "data" / "samples",
        output_path=output_path,
        use_sample=bool(args.sample),
    )
    print(f"Wrote {rows_written:,} rows to {output_path} (provisional schema).")
    print(scorer_msg)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
