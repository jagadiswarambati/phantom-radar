"""Export a compact offline JSON demo snapshot from dev stores & predictions (< 5 MB)."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from app.domain.scope import Role, Scope
from app.repositories.analytics_repository import AnalyticsRepository
from app.repositories.read_api import (
    FileReadConfig,
    FileReadRepository,
    MissingArtifactError,
)
from app.settings import get_raw_data_dir, resolve_r1_data_dir, resolve_repo_path

MAX_SNAPSHOT_BYTES = 5 * 1024 * 1024


def export_snapshot(
    *,
    raw_data_dir: Path,
    predictions_dev_path: Path,
    predictions_test_path: Path,
    evidence_score_path: Path,
    out_path: Path,
    n_stores: int = 3,
    n_days: int = 14,
    series_days: int = 60,
    source_label: str = "organisers synthetic pack, dev stores, dev labels",
) -> dict[str, Any]:
    """Generate a self-contained JSON snapshot for offline snapshot mode."""
    cfg = FileReadConfig(
        raw_data_dir=raw_data_dir,
        predictions_dev_path=predictions_dev_path,
        predictions_test_path=predictions_test_path,
        evidence_score_path=evidence_score_path,
    )
    repo = FileReadRepository(cfg)
    all_stores = repo.load_all_stores()
    dev_stores = [s for s in all_stores if s.label_split == "dev_labelled"]
    eff_cfg = cfg
    if dev_stores and predictions_dev_path.is_file():
        # Prefer dev-window predictions for dev_labelled stores so `known_label` is populated.
        eff_cfg = FileReadConfig(
            raw_data_dir=raw_data_dir,
            predictions_dev_path=predictions_dev_path,
            predictions_test_path=predictions_dev_path,
            evidence_score_path=evidence_score_path,
        )
    repo = FileReadRepository(eff_cfg)
    chosen_stores = (dev_stores if dev_stores else all_stores)[: max(1, n_stores)]

    all_ids = frozenset(s.store_id for s in chosen_stores)
    scope = Scope(user_id="snapshot_exporter", role=Role.ADMIN, allowed_store_ids=all_ids)

    stores_payload: list[dict[str, Any]] = []
    dates_by_store: dict[str, list[str]] = {}
    lists_by_store_date: dict[str, dict[str, Any]] = {}
    series_by_key: dict[str, dict[str, Any]] = {}

    for store in chosen_stores:
        stores_payload.append(
            {
                "store_id": store.store_id,
                "name": store.name,
                "store_format": store.store_format,
                "region": store.region,
                "city": store.city,
                "state": store.state,
                "label_split": store.label_split,
                "source": store.source,
            }
        )
        store_dates = repo.list_dates(scope, store_id=store.store_id)[: max(1, n_days)]
        dates_by_store[store.store_id] = [d.isoformat() for d in store_dates]
        store_lists: dict[str, Any] = {}
        for d in store_dates:
            daily = repo.get_daily_list(scope, store_id=store.store_id, target_date=d)
            store_lists[d.isoformat()] = {
                "store_id": daily.store_id,
                "date": daily.target_date.isoformat(),
                "label_split": daily.label_split,
                "items": [
                    {
                        "rank": item.rank,
                        "sku_id": item.sku_id,
                        "sku_name": item.sku_name,
                        "category": item.category,
                        "predicted_type": item.predicted_type,
                        "confidence": item.confidence,
                        "reason": item.reason,
                        "known_label": item.known_label,
                    }
                    for item in daily.items
                ],
            }
            for item in daily.items:
                series_key = f"{store.store_id}|{item.sku_id}|{d.isoformat()}"
                if series_key in series_by_key:
                    continue
                ser = repo.get_sku_series(
                    scope,
                    store_id=store.store_id,
                    sku_id=item.sku_id,
                    end_date=d,
                    days=series_days,
                )
                series_by_key[series_key] = {
                    "store_id": ser.store_id,
                    "sku_id": ser.sku_id,
                    "end_date": ser.end_date.isoformat(),
                    "usual_rate_28d": ser.usual_rate_28d,
                    "silent_run_days": ser.silent_run_days,
                    "rows": [
                        {
                            "date": pt.obs_date.isoformat(),
                            "units_sold": pt.units_sold,
                            "on_hand_eod": pt.on_hand_eod,
                            "on_promo": pt.on_promo,
                        }
                        for pt in ser.rows
                    ],
                }
        lists_by_store_date[store.store_id] = store_lists

    evidence_payload: dict[str, Any] | None = None
    try:
        ev = repo.get_evidence()
        evidence_payload = {
            "file_date": ev.file_date.isoformat(),
            "report": ev.report,
        }
    except MissingArtifactError:
        evidence_payload = None

    analytics_payload: dict[str, Any] | None = None
    all_window_dates = sorted({d_str for d_list in dates_by_store.values() for d_str in d_list})
    if all_window_dates:
        an_repo = AnalyticsRepository(eff_cfg)
        an_stores = dev_stores if dev_stores else chosen_stores
        an_scope = Scope(
            user_id="snapshot_exporter",
            role=Role.ADMIN,
            allowed_store_ids=frozenset(s.store_id for s in an_stores),
        )
        from datetime import date as _date

        w_from = _date.fromisoformat(all_window_dates[0])
        w_to = _date.fromisoformat(all_window_dates[-1])
        ov = an_repo.get_overview(an_scope, date_from=w_from, date_to=w_to)
        store_analytics_map: dict[str, Any] = {}
        for st in an_stores:
            sd = an_repo.get_store_analytics(
                an_scope, store_id=st.store_id, date_from=w_from, date_to=w_to
            )
            store_analytics_map[st.store_id] = {
                "store_id": sd.store_id,
                "name": sd.name,
                "store_format": sd.store_format,
                "region": sd.region,
                "city": sd.city,
                "state": sd.state,
                "label_split": sd.label_split,
                "date_from": sd.date_from.isoformat(),
                "date_to": sd.date_to.isoformat(),
                "available_min_date": sd.available_min_date.isoformat(),
                "available_max_date": sd.available_max_date.isoformat(),
                "list_stability": sd.list_stability,
                "dev_hit_rate": sd.dev_hit_rate,
                "daily": [
                    {
                        "date": pt.obs_date.isoformat(),
                        "units_sold_total": pt.units_sold_total,
                        "flagged_total": pt.flagged_total,
                        "phantom": pt.phantom,
                        "misplaced": pt.misplaced,
                        "delisted": pt.delisted,
                        "blank": pt.blank,
                        "list_stability": pt.list_stability,
                    }
                    for pt in sd.daily
                ],
                "top_categories": [
                    {
                        "category": c.category,
                        "flagged_total": c.flagged_total,
                        "phantom": c.phantom,
                        "misplaced": c.misplaced,
                        "delisted": c.delisted,
                    }
                    for c in sd.top_categories
                ],
                "persistent_skus": [
                    {
                        "sku_id": k.sku_id,
                        "sku_name": k.sku_name,
                        "category": k.category,
                        "days_listed": k.days_listed,
                        "mean_confidence": k.mean_confidence,
                        "latest_type": k.latest_type,
                    }
                    for k in sd.persistent_skus
                ],
            }
        ch = an_repo.get_chain_analytics(an_scope, target_date=w_to)
        analytics_payload = {
            "overview": {
                "date_from": ov.date_from.isoformat(),
                "date_to": ov.date_to.isoformat(),
                "available_min_date": ov.available_min_date.isoformat(),
                "available_max_date": ov.available_max_date.isoformat(),
                "stores_with_flags": ov.stores_with_flags,
                "total_flags": ov.total_flags,
                "phantom_total": ov.phantom_total,
                "misplaced_total": ov.misplaced_total,
                "delisted_total": ov.delisted_total,
                "blank_total": ov.blank_total,
                "phantom_share": ov.phantom_share,
                "misplaced_share": ov.misplaced_share,
                "avg_list_stability": ov.avg_list_stability,
                "stores": [
                    {
                        "store_id": row.store_id,
                        "name": row.name,
                        "store_format": row.store_format,
                        "region": row.region,
                        "city": row.city,
                        "state": row.state,
                        "label_split": row.label_split,
                        "flagged_total": row.flagged_total,
                        "phantom": row.phantom,
                        "misplaced": row.misplaced,
                        "delisted": row.delisted,
                        "blank": row.blank,
                        "mean_confidence": row.mean_confidence,
                        "units_sold_total": row.units_sold_total,
                        "flags_per_1000_units": row.flags_per_1000_units,
                        "dev_hit_rate": row.dev_hit_rate,
                    }
                    for row in ov.stores
                ],
            },
            "stores": store_analytics_map,
            "chain": {
                ch.target_date.isoformat(): {
                    "date": ch.target_date.isoformat(),
                    "available_min_date": ch.available_min_date.isoformat(),
                    "available_max_date": ch.available_max_date.isoformat(),
                    "multi_store_skus": [
                        {
                            "sku_id": m.sku_id,
                            "sku_name": m.sku_name,
                            "category": m.category,
                            "store_count": m.store_count,
                            "store_ids": list(m.store_ids),
                            "mean_confidence": m.mean_confidence,
                            "hypothesis_label": m.hypothesis_label,
                        }
                        for m in ch.multi_store_skus
                    ],
                    "by_format": [
                        {
                            "group_name": g.group_name,
                            "store_count": g.store_count,
                            "flagged_total": g.flagged_total,
                            "phantom": g.phantom,
                            "misplaced": g.misplaced,
                            "delisted": g.delisted,
                            "units_sold_total": g.units_sold_total,
                        }
                        for g in ch.by_format
                    ],
                    "by_region": [
                        {
                            "group_name": g.group_name,
                            "store_count": g.store_count,
                            "flagged_total": g.flagged_total,
                            "phantom": g.phantom,
                            "misplaced": g.misplaced,
                            "delisted": g.delisted,
                            "units_sold_total": g.units_sold_total,
                        }
                        for g in ch.by_region
                    ],
                }
            },
        }

    snapshot: dict[str, Any] = {
        "source": source_label,
        "stores": stores_payload,
        "dates_by_store": dates_by_store,
        "lists": lists_by_store_date,
        "series": series_by_key,
        "evidence": evidence_payload,
        "analytics": analytics_payload,
    }
    encoded = json.dumps(snapshot, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
    if len(encoded) > MAX_SNAPSHOT_BYTES:
        raise RuntimeError(
            f"Snapshot size {len(encoded)} bytes exceeds 5 MB limit ({MAX_SNAPSHOT_BYTES}). "
            "Reduce --stores or --days."
        )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(encoded)
    return {
        "out_path": str(out_path),
        "bytes": len(encoded),
        "stores": len(stores_payload),
        "dates_total": sum(len(v) for v in dates_by_store.values()),
        "series_count": len(series_by_key),
    }


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m cli.export_snapshot",
        description="Export a self-contained demo snapshot JSON for offline web mode.",
    )
    parser.add_argument("--stores", type=int, default=3, help="Number of dev stores to include.")
    parser.add_argument("--days", type=int, default=14, help="Last N prediction days per store.")
    parser.add_argument(
        "--series-days", type=int, default=60, help="Days of history per SKU chart."
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=Path("../web/public/demo/snapshot.json"),
        help="Destination JSON path.",
    )
    parser.add_argument(
        "--sample",
        action="store_true",
        help="Use committed synthetic CI sample data and predictions instead of data/raw.",
    )
    parser.add_argument(
        "--sample-pred",
        type=Path,
        default=None,
        help="Optional prediction CSV to use with --sample.",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for exporting the web snapshot JSON."""
    args = _build_parser().parse_args(list(argv) if argv is not None else None)
    if args.sample:
        raw_dir = resolve_repo_path("./data/samples")
        pred_dev = (
            args.sample_pred.resolve()
            if args.sample_pred is not None
            else resolve_repo_path("./reports/submission.csv")
        )
        pred_test = pred_dev
        evidence_path = resolve_repo_path("./reports/sample_score_missing.json")
        source_label = "synthetic CI sample fixture, dev stores, dev labels"
    else:
        raw_dir = resolve_r1_data_dir(resolve_repo_path(get_raw_data_dir()))
        pred_dev = resolve_repo_path("./reports/R1_predictions_dev.csv")
        pred_test = resolve_repo_path("./submission/R1_predictions.csv")
        evidence_path = resolve_repo_path("./reports/r1_dev_score.json")
        source_label = "organisers synthetic pack, dev stores, dev labels"

    try:
        summary = export_snapshot(
            raw_data_dir=raw_dir,
            predictions_dev_path=pred_dev,
            predictions_test_path=pred_test,
            evidence_score_path=evidence_path,
            out_path=args.out.resolve(),
            n_stores=args.stores,
            n_days=args.days,
            series_days=args.series_days,
            source_label=source_label,
        )
    except (FileNotFoundError, RuntimeError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    print(
        f"Exported snapshot -> {summary['out_path']} "
        f"({summary['bytes']} bytes, stores={summary['stores']}, "
        f"store_dates={summary['dates_total']}, series={summary['series_count']})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
