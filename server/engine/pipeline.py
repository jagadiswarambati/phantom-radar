"""Pure causal detection pipeline combining demand, HMM filter, features, typology, reasons."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date
from typing import Any

import numpy as np
from numpy.typing import NDArray

from engine.config import EngineConfig
from engine.demand import (
    ChainSignals,
    StoreDemandEstimate,
    detect_closed_store_days,
    estimate_store_demand,
)
from engine.features import (
    StoreFeatureContext,
    build_store_feature_context,
    extract_candidate_features,
)
from engine.filter import (
    FilterDayState,
    FilterReplayResult,
    init_filter_state,
    step_filter_day,
)
from engine.reasons import build_reason
from engine.typology import classify_candidate, to_official_predicted_type


@dataclass(frozen=True)
class EngineCandidate:
    """Single ranked alert emitted by the pure detection pipeline."""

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
    predicted_type: str = ""
    evidence: dict[str, Any] = field(default_factory=dict)
    is_hypothesis: bool = False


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
    feature_context: StoreFeatureContext | None = None,
    day_idx: int = 0,
    config: EngineConfig | None = None,
    official_slot_fill: bool | None = None,
) -> list[EngineCandidate]:
    """Select at most `config.max_per_store_day` alerts using strictly `< target_date` state."""
    cfg = config if config is not None else EngineConfig()
    slot_fill = cfg.official_slot_fill if official_slot_fill is None else official_slot_fill

    posteriors = state_before_day.posteriors(cfg)
    silent = state_before_day.silent_days
    last_oh = state_before_day.last_on_hand
    stock_ok = np.isfinite(last_oh) & (last_oh > 0.0) & np.isfinite(posteriors)

    primary_mask = (
        (~abstain)
        & np.isfinite(expected_demand)
        & (expected_demand >= cfg.min_expected_daily_rate)
        & (silent >= cfg.min_silent_days)
        & (posteriors >= cfg.filter_min_score_threshold)
        & stock_ok
    )
    primary_idxs = np.flatnonzero(primary_mask)
    lost_arr = (
        expected_lost_units
        if expected_lost_units is not None
        else np.where(np.isfinite(expected_demand), expected_demand, 0.0)
        * silent.astype(np.float64)
    )

    primary_rows: list[tuple[float, float, str, int]] = []
    for k in primary_idxs.tolist():
        score_val = min(1.0, max(0.0, round(float(posteriors[k]), 4)))
        lost_val = float(lost_arr[k])
        primary_rows.append((score_val, lost_val, state_before_day.sku_ids[k], k))
    primary_rows.sort(key=lambda item: (-item[0], -item[1], item[2]))
    chosen_indices: list[tuple[int, float, float]] = [
        (k, score_val, lost_val)
        for score_val, lost_val, _sid, k in primary_rows[: cfg.max_per_store_day]
    ]

    if slot_fill and len(chosen_indices) < cfg.max_per_store_day:
        fallback_mask = stock_ok & (~primary_mask)
        fallback_idxs = np.flatnonzero(fallback_mask)
        fallback_rows: list[tuple[int, float, float, str, int]] = []
        for k in fallback_idxs.tolist():
            score_val = min(1.0, max(0.0, round(float(posteriors[k]), 4)))
            exp_val = float(expected_demand[k]) if np.isfinite(expected_demand[k]) else 0.0
            abs_flag = 1 if bool(abstain[k]) else 0
            fallback_rows.append((abs_flag, score_val, exp_val, state_before_day.sku_ids[k], k))
        fallback_rows.sort(key=lambda item: (item[0], -item[1], -item[2], item[3]))
        needed = cfg.max_per_store_day - len(chosen_indices)
        for _abs_flag, score_val, _exp_val, _sid, k in fallback_rows[:needed]:
            lost_val = float(lost_arr[k]) if np.isfinite(lost_arr[k]) else 0.0
            chosen_indices.append((k, score_val, lost_val))

    if not chosen_indices:
        return []

    out: list[EngineCandidate] = []
    for rank, (k, score_val, lost_val) in enumerate(chosen_indices, start=1):
        sku_id = state_before_day.sku_ids[k]
        sil = int(silent[k])
        raw_exp = expected_demand[k]
        exp_daily = (
            float(raw_exp)
            if np.isfinite(raw_exp)
            else float(state_before_day.last_expected_demand[k])
        )
        oh_val = float(last_oh[k])
        lost_rounded = round(lost_val, 2)
        exp_rounded = round(exp_daily, 3)
        oh_rounded = round(oh_val, 2)

        if feature_context is not None:
            feat_res = extract_candidate_features(
                ctx=feature_context,
                sku_idx=k,
                day_idx=day_idx,
                silent_days=sil,
                expected_daily=exp_daily,
                expected_lost_units=lost_val,
                last_on_hand=oh_val,
                posterior_phantom=score_val,
                abstain=bool(abstain[k]),
            )
            ev_dict: dict[str, Any] = dict(feat_res.values)
            disabled_feats = dict(feat_res.disabled_features)
        else:
            ev_dict = {
                "days_silent_recorded": sil,
                "expected_daily": exp_rounded,
                "expected_lost_units": lost_rounded,
                "last_on_hand": oh_rounded,
                "posterior_phantom": score_val,
                "abstain": bool(abstain[k]),
            }
            disabled_feats = {}

        ev_dict["rank"] = rank
        ev_dict["silent_days"] = sil
        decision = classify_candidate(ev_dict, config=cfg)
        pred_type = to_official_predicted_type(decision.candidate_type)
        ev_dict["trigger_evidence"] = dict(decision.trigger_evidence)
        ev_dict["rule_id"] = decision.rule_id
        ev_dict["is_hypothesis"] = decision.is_hypothesis
        ev_dict["predicted_type"] = pred_type
        if disabled_feats:
            ev_dict["disabled_features"] = disabled_feats

        reason = build_reason(decision.candidate_type, ev_dict, config=cfg)
        out.append(
            EngineCandidate(
                store_id=store_id,
                sku_id=sku_id,
                candidate_date=target_date,
                rank=rank,
                score=score_val,
                candidate_type=decision.candidate_type,
                scope_flag="store_local",
                reason=reason,
                silent_days=sil,
                expected_daily=exp_rounded,
                expected_lost_units=lost_rounded,
                last_on_hand=oh_rounded,
                predicted_type=pred_type,
                evidence=ev_dict,
                is_hypothesis=decision.is_hypothesis,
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
    sku_categories: Sequence[str | None] | Mapping[str, str | None] | None = None,
    config: EngineConfig | None = None,
    initial_state: FilterDayState | None = None,
    log_disabled_features: bool = True,
    official_slot_fill: bool | None = None,
    emit_dates: frozenset[date] | None = None,
) -> StorePipelineResult:
    """Run causal demand estimation, HMM filter, L4 features, L7 typology, and template reasons."""
    cfg = config if config is not None else EngineConfig()
    slot_fill = cfg.official_slot_fill if official_slot_fill is None else official_slot_fill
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

    feat_ctx = build_store_feature_context(
        dates=date_list,
        sku_ids=sku_list,
        units_sold=units_sold,
        on_hand=on_hand,
        recorded=recorded,
        on_promo=on_promo,
        chain_signals=chain_signals,
        sku_categories=sku_categories,
        config=cfg,
        log_disabled=log_disabled_features,
    )

    closed_days = detect_closed_store_days(
        units_sold=units_sold,
        recorded=recorded,
        min_skus=cfg.closed_day_min_skus,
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
            should_emit = emit_dates is None or target_date in emit_dates
            if should_emit and (slot_fill or np.any(state.silent_days >= cfg.min_silent_days)):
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
                    feature_context=feat_ctx,
                    day_idx=d_idx,
                    config=cfg,
                    official_slot_fill=slot_fill,
                )
                candidates.extend(day_cands)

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
                is_closed_store_day=bool(closed_days[d_idx]),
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
    official_slot_fill: bool | None = None,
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
        official_slot_fill=official_slot_fill,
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
