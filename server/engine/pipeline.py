"""Pure, causal store detection pipeline combining demand estimation and HMM suspicion filtering."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date

import numpy as np
from numpy.typing import NDArray

from engine.config import EngineConfig
from engine.demand import ChainSignals, StoreDemandEstimate, estimate_store_demand
from engine.filter import (
    FilterDayState,
    FilterReplayResult,
    init_filter_state,
    step_filter_day,
)


@dataclass(frozen=True)
class EngineCandidate:
    """Single ranked phantom-stockout alert emitted by the pure detection pipeline."""

    store_id: str
    sku_id: str
    candidate_date: date
    rank: int
    score: float
    candidate_type: str
    scope_flag: str
    reason: str
    silent_days: int
    expected_daily: float
    expected_lost_units: float
    last_on_hand: float


@dataclass(frozen=True)
class StorePipelineResult:
    """Full pipeline outputs for one store across all dates."""

    candidates: list[EngineCandidate]
    final_state: FilterDayState
    demand_estimate: StoreDemandEstimate
    replay: FilterReplayResult


def select_morning_candidates(
    *,
    store_id: str,
    target_date: date,
    state_before_day: FilterDayState,
    expected_demand: NDArray[np.float64],
    abstain: NDArray[np.bool_],
    expected_lost_units: NDArray[np.float64] | None = None,
    config: EngineConfig | None = None,
) -> list[EngineCandidate]:
    """Select at most `config.max_per_store_day` alerts using strictly `< target_date` state."""
    cfg = config if config is not None else EngineConfig()
    posteriors = state_before_day.posteriors(cfg)
    silent = state_before_day.silent_days
    last_oh = state_before_day.last_on_hand

    mask = (
        (~abstain)
        & np.isfinite(expected_demand)
        & (expected_demand >= cfg.min_expected_daily_rate)
        & (silent >= cfg.min_silent_days)
        & np.isfinite(posteriors)
        & (posteriors >= cfg.filter_min_score_threshold)
        & np.isfinite(last_oh)
        & (last_oh > 0.0)
    )
    idxs = np.flatnonzero(mask)
    if len(idxs) == 0:
        return []

    lost_arr = (
        expected_lost_units
        if expected_lost_units is not None
        else expected_demand * silent.astype(np.float64)
    )

    day_rows: list[tuple[float, float, str, int]] = []
    for k in idxs.tolist():
        score_val = round(float(posteriors[k]), 4)
        lost_val = float(lost_arr[k])
        day_rows.append((score_val, lost_val, state_before_day.sku_ids[k], k))

    day_rows.sort(key=lambda item: (-item[0], -item[1], item[2]))
    capped = day_rows[: cfg.max_per_store_day]

    out: list[EngineCandidate] = []
    for rank, (score_val, lost_val, sku_id, k) in enumerate(capped, start=1):
        sil = int(silent[k])
        exp_daily = float(expected_demand[k])
        oh_val = float(last_oh[k])
        oh_display = round(oh_val) if abs(oh_val - round(oh_val)) < 1e-6 else round(oh_val, 1)
        reason = (
            f"0 sales for {sil} days despite {oh_display} on hand "
            f"(~{exp_daily:.1f} expected/day; {score_val * 100:.0f}% suspicion)"
        )
        out.append(
            EngineCandidate(
                store_id=store_id,
                sku_id=sku_id,
                candidate_date=target_date,
                rank=rank,
                score=score_val,
                candidate_type="phantom",
                scope_flag="store_local",
                reason=reason,
                silent_days=sil,
                expected_daily=round(exp_daily, 3),
                expected_lost_units=round(lost_val, 2),
                last_on_hand=round(oh_val, 2),
            )
        )
    return out


def run_store_pipeline(
    *,
    store_id: str,
    dates: Sequence[date],
    sku_ids: Sequence[str],
    units_sold: NDArray[np.float64],
    on_hand: NDArray[np.float64],
    recorded: NDArray[np.bool_],
    on_promo: NDArray[np.bool_] | None = None,
    store_format: str = "standard",
    chain_signals: ChainSignals | None = None,
    config: EngineConfig | None = None,
    initial_state: FilterDayState | None = None,
) -> StorePipelineResult:
    """Run causal demand estimation + two-state HMM filter across `(n_skus, n_days)`."""
    cfg = config if config is not None else EngineConfig()
    date_list = list(dates)
    sku_list = list(sku_ids)
    n_skus = len(sku_list)
    n_days = len(date_list)
    promo_mat = on_promo if on_promo is not None else np.zeros((n_skus, n_days), dtype=bool)

    demand_est = estimate_store_demand(
        dates=date_list,
        sku_ids=sku_list,
        store_format=store_format,
        units_sold=units_sold,
        on_hand=on_hand,
        on_promo=promo_mat,
        recorded=recorded,
        chain_signals=chain_signals,
        config=cfg,
    )

    state = (
        initial_state.copy()
        if initial_state is not None
        else init_filter_state(sku_list, config=cfg)
    )
    post_hist = np.zeros((n_skus, n_days), dtype=np.float64)
    silent_hist = np.zeros((n_skus, n_days), dtype=np.int64)
    elig_hist = np.zeros((n_skus, n_days), dtype=bool)
    candidates: list[EngineCandidate] = []

    if n_skus > 0 and n_days > 0:
        clean_exp = np.where(
            np.isfinite(demand_est.expected_demand), demand_est.expected_demand, 0.0
        )
        cumsum_exp = np.cumsum(clean_exp, axis=1)
        sku_idx = np.arange(n_skus)

        for d_idx, target_date in enumerate(date_list):
            # Morning check list for `target_date` uses strictly `< target_date` filter state
            if np.any(state.silent_days >= cfg.min_silent_days):
                sil = state.silent_days
                prev_idx = d_idx - 1
                starts = np.maximum(0, d_idx - sil)
                end_vals = cumsum_exp[sku_idx, max(0, prev_idx)] if d_idx > 0 else np.zeros(n_skus)
                before_vals = np.where(
                    starts > 0,
                    cumsum_exp[sku_idx, np.maximum(0, starts - 1)],
                    0.0,
                )
                lost_units = np.maximum(0.0, end_vals - before_vals)
                day_cands = select_morning_candidates(
                    store_id=store_id,
                    target_date=target_date,
                    state_before_day=state,
                    expected_demand=demand_est.expected_demand[:, d_idx],
                    abstain=demand_est.abstain[:, d_idx],
                    expected_lost_units=lost_units,
                    config=cfg,
                )
                candidates.extend(day_cands)

            # End-of-day filter update absorbs `target_date` observations for `d_idx + 1`
            step = step_filter_day(
                state,
                current_date=target_date,
                units_sold=units_sold[:, d_idx],
                on_hand=on_hand[:, d_idx],
                recorded=recorded[:, d_idx],
                expected_demand=demand_est.expected_demand[:, d_idx],
                dispersion=demand_est.dispersion[:, d_idx],
                abstain=demand_est.abstain[:, d_idx],
                config=cfg,
            )
            state = step.state
            post_hist[:, d_idx] = step.posterior_phantom
            silent_hist[:, d_idx] = step.silent_days
            elig_hist[:, d_idx] = step.eligible

    replay = FilterReplayResult(
        dates=tuple(date_list),
        sku_ids=tuple(sku_list),
        posterior_phantom=post_hist,
        silent_days=silent_hist,
        eligible=elig_hist,
        final_state=state,
    )
    return StorePipelineResult(
        candidates=candidates,
        final_state=state,
        demand_estimate=demand_est,
        replay=replay,
    )


def run_store_incremental_step(
    *,
    store_id: str,
    state_before_day: FilterDayState,
    target_date: date,
    units_sold: NDArray[np.float64],
    on_hand: NDArray[np.float64],
    recorded: NDArray[np.bool_],
    expected_demand: NDArray[np.float64],
    dispersion: NDArray[np.float64],
    abstain: NDArray[np.bool_],
    config: EngineConfig | None = None,
) -> tuple[list[EngineCandidate], FilterDayState]:
    """Emit morning alerts for `target_date` from `state_before_day`, then absorb `target_date`."""
    cfg = config if config is not None else EngineConfig()
    cands = select_morning_candidates(
        store_id=store_id,
        target_date=target_date,
        state_before_day=state_before_day,
        expected_demand=expected_demand,
        abstain=abstain,
        config=cfg,
    )
    step = step_filter_day(
        state_before_day,
        current_date=target_date,
        units_sold=units_sold,
        on_hand=on_hand,
        recorded=recorded,
        expected_demand=expected_demand,
        dispersion=dispersion,
        abstain=abstain,
        config=cfg,
    )
    return cands, step.state
