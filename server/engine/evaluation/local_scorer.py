"""Local clone of RT-01 scoring rules: precision@20 per store-day and recall.

Used only when the organisers' `data/raw/evaluate.py` is not yet present (`README.md` §4.3).
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date


@dataclass(frozen=True)
class EvaluationResult:
    """Summary metrics computed by `evaluate_predictions`."""

    precision_at_k: float
    recall: float
    k: int
    store_days_evaluated: int
    true_positives: int
    total_predicted: int
    total_ground_truth_positives: int
    source_label: str = "synthetic"


def evaluate_predictions(
    *,
    predictions_by_store_day: dict[tuple[date, str], list[str]],
    positives_by_store_day: dict[tuple[date, str], set[str]],
    k: int = 20,
    source_label: str = "synthetic",
) -> EvaluationResult:
    """Compute macro precision@k per store-day (with positives) and global recall.

    Args:
        predictions_by_store_day: Ordered list of predicted `sku_id`s per `(date, store_id)`.
            Raises `ValueError` if any store-day exceeds `k` items.
        positives_by_store_day: Set of true phantom `sku_id`s per `(date, store_id)`.
        k: Maximum budget per store-day (default 20).
        source_label: Honest provenance tag (`'synthetic'` or `'real'`).
    """
    for (day, store_id), preds in predictions_by_store_day.items():
        if len(preds) > k:
            raise ValueError(
                f"Budget violation on ({day.isoformat()}, {store_id}): {len(preds)} > {k}"
            )

    positive_days = [key for key, truth in positives_by_store_day.items() if truth]
    if not positive_days:
        total_pred = sum(len(v) for v in predictions_by_store_day.values())
        return EvaluationResult(
            precision_at_k=0.0,
            recall=0.0,
            k=k,
            store_days_evaluated=0,
            true_positives=0,
            total_predicted=total_pred,
            total_ground_truth_positives=0,
            source_label=source_label,
        )

    prec_sum = 0.0
    total_tp = 0
    total_truth = 0

    for key in positive_days:
        truth_skus = positives_by_store_day[key]
        pred_skus = predictions_by_store_day.get(key, [])[:k]
        hits = len(set(pred_skus) & truth_skus)
        denom = min(k, len(pred_skus)) if pred_skus else k
        prec_sum += hits / denom
        total_tp += hits
        total_truth += len(truth_skus)

    total_pred = sum(len(v[:k]) for v in predictions_by_store_day.values())
    return EvaluationResult(
        precision_at_k=prec_sum / len(positive_days),
        recall=total_tp / total_truth if total_truth > 0 else 0.0,
        k=k,
        store_days_evaluated=len(positive_days),
        true_positives=total_tp,
        total_predicted=total_pred,
        total_ground_truth_positives=total_truth,
        source_label=source_label,
    )


def build_prediction_map(rows: list[tuple[date, str, str]]) -> dict[tuple[date, str], list[str]]:
    """Group `(date, store_id, sku_id)` tuples into ordered store-day SKU lists."""
    grouped: dict[tuple[date, str], list[str]] = defaultdict(list)
    for obs_date, store_id, sku_id in rows:
        grouped[(obs_date, store_id)].append(sku_id)
    return dict(grouped)
