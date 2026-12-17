"""Pure, causal baseline phantom stock-out detector (Prompt 4B).

Invariants:
    - Predictions for `target_date` use strictly observations with `obs_date < target_date`.
    - Missing rows (`recorded == False`) are *no record*, never zero sales.
    - Stock-out days (`on_hand <= 0`) are never phantom evidence.
    - Emits at most `config.max_per_store_day` (default 20) items per store-day.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

import numpy as np
from numpy.typing import NDArray


@dataclass(frozen=True)
class BaselineConfig:
    """Typed hyperparameters for the causal baseline detector."""

    max_per_store_day: int = 20
    min_history_days: int = 7
    min_silent_days: int = 2
    min_expected_daily_rate: float = 0.25
    min_score_threshold: float = 0.20
    prior_alpha: float = 0.5
    prior_beta: float = 2.0
    weekday_prior_weight: float = 4.0
    weekday_min_factor: float = 0.5
    weekday_max_factor: float = 2.0
    score_scale_units: float = 6.0


@dataclass(frozen=True)
class BaselineObservation:
    """One recorded store-SKU-day observation passed to the baseline engine."""

    obs_date: date
    sku_id: str
    units_sold: float | None
    on_hand: float | None


@dataclass(frozen=True)
class BaselineCandidate:
    """One ranked daily candidate emitted by the baseline detector."""

    candidate_date: date
    store_id: str
    sku_id: str
    rank: int
    score: float
    candidate_type: str
    scope_flag: str
    reason: str
    silent_days: int
    expected_daily: float
    expected_lost_units: float
    last_on_hand: float


def score_store_matrix(
    *,
    store_id: str,
    dates: list[date],
    sku_ids: list[str],
    units_sold: NDArray[np.float64],
    on_hand: NDArray[np.float64],
    recorded: NDArray[np.bool_],
    config: BaselineConfig | None = None,
) -> list[BaselineCandidate]:
    """Score all dates for one store strictly causally from aligned `(n_skus, n_days)` arrays.

    Args:
        store_id: Store identifier.
        dates: Sorted ascending list of calendar dates (`len == n_days`).
        sku_ids: List of SKU identifiers (`len == n_skus`).
        units_sold: Float array `(n_skus, n_days)`; `NaN` when missing/unrecorded.
        on_hand: Float array `(n_skus, n_days)`; `NaN` when missing/unrecorded.
        recorded: Boolean array `(n_skus, n_days)` indicating recorded rows.
        config: Optional `BaselineConfig`; defaults to documented `BaselineConfig()`.
    """
    cfg = config if config is not None else BaselineConfig()
    n_skus = len(sku_ids)
    n_days = len(dates)
    if n_skus == 0 or n_days == 0:
        return []

    if units_sold.shape != (n_skus, n_days) or on_hand.shape != (n_skus, n_days):
        raise ValueError("Observation array shapes must match (len(sku_ids), len(dates)).")
    if recorded.shape != (n_skus, n_days):
        raise ValueError("Recorded mask shape must match (len(sku_ids), len(dates)).")

    # Running causal state from days strictly < t
    silent_days = np.zeros(n_skus, dtype=np.int64)
    last_on_hand = np.full(n_skus, np.nan, dtype=np.float64)
    valid_count = np.zeros(n_skus, dtype=np.int64)
    valid_sales_sum = np.zeros(n_skus, dtype=np.float64)
    wd_count = np.zeros((n_skus, 7), dtype=np.int64)
    wd_sales_sum = np.zeros((n_skus, 7), dtype=np.float64)

    results: list[BaselineCandidate] = []

    for t, target_date in enumerate(dates):
        wd = target_date.weekday()

        # Score target_date using ONLY state accumulated from indices < t
        eligible = (
            (valid_count >= cfg.min_history_days)
            & (silent_days >= cfg.min_silent_days)
            & (~np.isnan(last_on_hand))
            & (last_on_hand > 0.0)
        )
        if np.any(eligible):
            elig_idx = np.nonzero(eligible)[0]
            base_rate = (valid_sales_sum[elig_idx] + cfg.prior_alpha) / (
                valid_count[elig_idx] + cfg.prior_beta
            )
            wd_rate = (wd_sales_sum[elig_idx, wd] + cfg.weekday_prior_weight * base_rate) / (
                wd_count[elig_idx, wd] + cfg.weekday_prior_weight
            )
            wd_factor = np.clip(
                wd_rate / np.maximum(base_rate, 1e-9),
                cfg.weekday_min_factor,
                cfg.weekday_max_factor,
            )
            expected_daily = base_rate * wd_factor

            rate_ok = expected_daily >= cfg.min_expected_daily_rate
            if np.any(rate_ok):
                cand_indices = elig_idx[rate_ok]
                cand_expected = expected_daily[rate_ok]
                cand_silent = silent_days[cand_indices]
                cand_stock = last_on_hand[cand_indices]
                expected_lost = cand_silent.astype(np.float64) * cand_expected
                scores = 1.0 - np.exp(-expected_lost / cfg.score_scale_units)

                scored_rows: list[tuple[float, str, int, float, float, float]] = []
                for idx_pos in range(len(cand_indices)):
                    sc = float(scores[idx_pos])
                    if sc < cfg.min_score_threshold:
                        continue
                    k_idx = int(cand_indices[idx_pos])
                    scored_rows.append(
                        (
                            sc,
                            sku_ids[k_idx],
                            int(cand_silent[idx_pos]),
                            float(cand_expected[idx_pos]),
                            float(expected_lost[idx_pos]),
                            float(cand_stock[idx_pos]),
                        )
                    )

                scored_rows.sort(key=lambda item: (-item[0], item[1]))
                for rank_num, item in enumerate(scored_rows[: cfg.max_per_store_day], start=1):
                    sc, sku, sil, exp_d, exp_l, stock_val = item
                    reason = (
                        f"{sil} recorded silent days with {stock_val:g} units on hand; "
                        f"expected {exp_d:.2f}/day ({exp_l:.1f} expected lost units)"
                    )
                    results.append(
                        BaselineCandidate(
                            candidate_date=target_date,
                            store_id=store_id,
                            sku_id=sku,
                            rank=rank_num,
                            score=round(sc, 6),
                            candidate_type="phantom",
                            scope_flag="store_local",
                            reason=reason,
                            silent_days=sil,
                            expected_daily=round(exp_d, 4),
                            expected_lost_units=round(exp_l, 2),
                            last_on_hand=float(stock_val),
                        )
                    )

        # Advance state with day t observations for future days (> t)
        rec_t = recorded[:, t]
        if not np.any(rec_t):
            continue

        sales_t = units_sold[:, t]
        stock_t = on_hand[:, t]

        valid_stock = (~np.isnan(stock_t)) & (stock_t > 0.0)
        valid_sale = (~np.isnan(sales_t)) & (sales_t >= 0.0)

        is_silent_t = rec_t & valid_stock & (~np.isnan(sales_t)) & (sales_t == 0.0)
        reset_t = rec_t & (~is_silent_t)

        silent_days[is_silent_t] += 1
        silent_days[reset_t] = 0

        has_stock_val = rec_t & (~np.isnan(stock_t))
        last_on_hand[has_stock_val] = stock_t[has_stock_val]

        fit_mask = rec_t & valid_stock & valid_sale
        if np.any(fit_mask):
            valid_count[fit_mask] += 1
            valid_sales_sum[fit_mask] += sales_t[fit_mask]
            wd_count[fit_mask, wd] += 1
            wd_sales_sum[fit_mask, wd] += sales_t[fit_mask]

    return results


def score_store_observations(
    *,
    store_id: str,
    observations: list[BaselineObservation],
    config: BaselineConfig | None = None,
) -> list[BaselineCandidate]:
    """Convenience entrypoint scoring a list of `BaselineObservation` rows for one store."""
    if not observations:
        return []

    dates = sorted({obs.obs_date for obs in observations})
    sku_ids = sorted({obs.sku_id for obs in observations})
    date_index = {d: i for i, d in enumerate(dates)}
    sku_index = {s: i for i, s in enumerate(sku_ids)}

    n_skus = len(sku_ids)
    n_days = len(dates)
    units_sold = np.full((n_skus, n_days), np.nan, dtype=np.float64)
    on_hand = np.full((n_skus, n_days), np.nan, dtype=np.float64)
    recorded = np.zeros((n_skus, n_days), dtype=bool)

    for obs in observations:
        k_i = sku_index[obs.sku_id]
        d_i = date_index[obs.obs_date]
        recorded[k_i, d_i] = True
        if obs.units_sold is not None:
            units_sold[k_i, d_i] = obs.units_sold
        if obs.on_hand is not None:
            on_hand[k_i, d_i] = obs.on_hand

    return score_store_matrix(
        store_id=store_id,
        dates=dates,
        sku_ids=sku_ids,
        units_sold=units_sold,
        on_hand=on_hand,
        recorded=recorded,
        config=config,
    )
