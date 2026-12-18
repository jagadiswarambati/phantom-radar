"""Shared causal detection batch runner invoked by both CLI and admin trigger."""

from __future__ import annotations

import csv
import hashlib
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import duckdb
import numpy as np
from engine.config import EngineConfig
from engine.demand import ChainSignalAccumulator
from engine.detectability import assess_store_detectability
from engine.filter import FilterDayState
from engine.pipeline import run_store_pipeline
from engine.systemic import (
    SystemicSignalAccumulator,
    collect_store_morning_systemic_inputs,
)
from numpy.typing import NDArray
from sqlalchemy.orm import Session, sessionmaker

from app.domain.models import (
    Candidate,
    CandidateScopeFlag,
    CandidateType,
    ChartSeriesPoint,
    DetectabilityRecord,
    FilterState,
    JobRun,
    JobStatus,
    Sku,
    SourceKind,
    Store,
    SystemicIssue,
    VerdictReasonCode,
)
from app.domain.scope import Role, Scope
from app.repositories.base import StoreLockBusyError
from app.repositories.sqlite import SQLAlchemyStoreRepository, SQLAlchemySystemMetadataRepository
from app.services.closure_service import resolve_effective_verdicts


class JobTimeoutError(TimeoutError):
    """Raised when a detection job exceeds its configured execution timeout."""


@dataclass(frozen=True)
class DetectionRunOutcome:
    """Summary of an incremental, lock-guarded, checkpointed detection job."""

    source: SourceKind
    job_id: str
    status: JobStatus
    candidates_written: int
    chart_points_written: int
    stores_completed: tuple[str, ...]
    stores_skipped: tuple[str, ...]
    target_dates: tuple[date, ...]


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


def _load_store_arrays(
    con: duckdb.DuckDBPyConnection,
    store_id: str,
    dates_d64: NDArray[np.datetime64],
    skus_arr: NDArray[np.str_],
    *,
    stock_col: str = "on_hand",
    table_name: str = "obs_source",
) -> tuple[
    NDArray[np.float64],
    NDArray[np.float64],
    NDArray[np.bool_],
    NDArray[np.bool_],
]:
    n_skus = len(skus_arr)
    n_days = len(dates_d64)
    units_sold = np.full((n_skus, n_days), np.nan, dtype=np.float64)
    on_hand = np.full((n_skus, n_days), np.nan, dtype=np.float64)
    on_promo = np.zeros((n_skus, n_days), dtype=bool)
    recorded = np.zeros((n_skus, n_days), dtype=bool)

    queries: dict[tuple[str, str], str] = {
        ("obs_source", "on_hand_eod"): (
            "SELECT CAST(date AS DATE) AS d, sku_id, CAST(units_sold AS DOUBLE) AS sold, "
            "CAST(on_hand_eod AS DOUBLE) AS stock, on_promo FROM obs_source WHERE store_id = ?"
        ),
        ("obs_source", "on_hand"): (
            "SELECT CAST(date AS DATE) AS d, sku_id, CAST(units_sold AS DOUBLE) AS sold, "
            "CAST(on_hand AS DOUBLE) AS stock, on_promo FROM obs_source WHERE store_id = ?"
        ),
        ("obs_causal", "on_hand_eod"): (
            "SELECT CAST(date AS DATE) AS d, sku_id, CAST(units_sold AS DOUBLE) AS sold, "
            "CAST(on_hand_eod AS DOUBLE) AS stock, on_promo FROM obs_causal WHERE store_id = ?"
        ),
        ("obs_causal", "on_hand"): (
            "SELECT CAST(date AS DATE) AS d, sku_id, CAST(units_sold AS DOUBLE) AS sold, "
            "CAST(on_hand AS DOUBLE) AS stock, on_promo FROM obs_causal WHERE store_id = ?"
        ),
    }
    col_key = "on_hand_eod" if stock_col == "on_hand_eod" else "on_hand"
    query = queries.get((table_name, col_key))
    if query is None:
        raise ValueError(f"Unsupported observation relation: {table_name}")
    arrs = con.execute(query, [store_id]).fetchnumpy()
    if len(arrs["d"]) == 0:
        return units_sold, on_hand, on_promo, recorded

    d_pos = np.searchsorted(dates_d64, arrs["d"].astype("datetime64[D]"))
    k_pos = np.searchsorted(skus_arr, arrs["sku_id"].astype(str))
    recorded[k_pos, d_pos] = True
    units_sold[k_pos, d_pos] = np.ma.filled(arrs["sold"].astype(np.float64), np.nan)
    on_hand[k_pos, d_pos] = np.ma.filled(arrs["stock"].astype(np.float64), np.nan)
    on_promo[k_pos, d_pos] = np.ma.filled(arrs["on_promo"].astype(bool), False)
    return units_sold, on_hand, on_promo, recorded


def run_detection_batch(
    session_factory: sessionmaker[Session],
    *,
    parquet_dir: Path,
    samples_dir: Path,
    use_sample: bool = False,
    config: EngineConfig | None = None,
) -> tuple[SourceKind, list[Candidate]]:
    """Run two-pass causal demand + HMM detection and persist candidates/states/systemic rows."""
    meta_repo = SQLAlchemySystemMetadataRepository(session_factory)
    now = datetime.now(UTC)
    cfg = config if config is not None else EngineConfig()

    con = duckdb.connect(":memory:")
    try:
        if use_sample:
            _load_sample_catalog(samples_dir, meta_repo, now)
            sample_csv = samples_dir / "observations_sample.csv"
            if not sample_csv.is_file():
                raise FileNotFoundError(f"Sample dataset not found: {sample_csv}")
            rel = con.read_csv(str(sample_csv), header=True)
            rel.create_view("obs_source")
            stock_col = "on_hand_eod" if "on_hand_eod" in rel.columns else "on_hand"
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
            rel = con.read_parquet(file_list)
            rel.create_view("obs_source")
            stock_col = "on_hand_eod" if "on_hand_eod" in rel.columns else "on_hand"

        store_formats = meta_repo.list_store_formats()
        sku_categories = {
            s.sku_id: s.category for s in meta_repo.list_skus() if s.category is not None
        }
        store_ids = [
            str(r[0])
            for r in con.execute(
                "SELECT DISTINCT store_id FROM obs_source ORDER BY store_id"
            ).fetchall()
        ]
        dates: list[date] = [
            r[0]
            for r in con.execute(
                "SELECT DISTINCT CAST(date AS DATE) AS d FROM obs_source ORDER BY d"
            ).fetchall()
        ]
        sku_ids = [
            str(r[0])
            for r in con.execute(
                "SELECT DISTINCT sku_id FROM obs_source ORDER BY sku_id"
            ).fetchall()
        ]
        dates_d64 = np.array([d.isoformat() for d in dates], dtype="datetime64[D]")
        skus_arr = np.array(sku_ids, dtype=str)

        accumulator = ChainSignalAccumulator(dates=dates, sku_ids=sku_ids, config=cfg)
        for sid in store_ids:
            u_sold, on_h, _on_p, rec = _load_store_arrays(
                con, sid, dates_d64, skus_arr, stock_col=stock_col
            )
            accumulator.add_store(
                store_format=store_formats.get(sid, "standard"),
                units_sold=u_sold,
                on_hand=on_h,
                recorded=rec,
            )
        chain_signals = accumulator.build()

        sys_acc = SystemicSignalAccumulator(dates=dates, sku_ids=sku_ids, config=cfg)
        for sid in store_ids:
            u_sold, on_h, on_p, rec = _load_store_arrays(
                con, sid, dates_d64, skus_arr, stock_col=stock_col
            )
            post_b, sil_b, oh_b, lost_b, elig_b = collect_store_morning_systemic_inputs(
                dates=dates,
                sku_ids=sku_ids,
                store_format=store_formats.get(sid, "standard"),
                units_sold=u_sold,
                on_hand=on_h,
                recorded=rec,
                on_promo=on_p,
                chain_signals=chain_signals,
                config=cfg,
            )
            sys_acc.add_store(
                store_id=sid,
                recorded=rec,
                units_sold=u_sold,
                on_hand=on_h,
                posterior_before_day=post_b,
                silent_days_before_day=sil_b,
                last_on_hand_before_day=oh_b,
                expected_lost_before_day=lost_b,
                eligible_mask=elig_b,
            )
        sys_res = sys_acc.build()
        sys_entities = [
            SystemicIssue(
                issue_id=f"sys_{iss.issue_date.isoformat()}_{iss.sku_id}",
                issue_date=iss.issue_date,
                sku_id=iss.sku_id,
                affected_store_ids=iss.affected_store_ids,
                affected_store_count=iss.affected_store_count,
                onset_date=iss.onset_date,
                estimated_lost_units=iss.estimated_lost_units,
                summary=iss.summary,
                source=source_kind,
                created_at=now,
            )
            for iss in sys_res.issues
        ]

        all_candidates: list[Candidate] = []
        all_filter_states: list[FilterState] = []
        all_detectability: list[DetectabilityRecord] = []
        for store_idx, sid in enumerate(store_ids):
            u_sold, on_h, on_p, rec = _load_store_arrays(
                con, sid, dates_d64, skus_arr, stock_col=stock_col
            )
            pipeline_res = run_store_pipeline(
                store_id=sid,
                dates=dates,
                sku_ids=sku_ids,
                units_sold=u_sold,
                on_hand=on_h,
                recorded=rec,
                on_promo=on_p,
                store_format=store_formats.get(sid, "standard"),
                chain_signals=chain_signals,
                sku_categories=sku_categories if sku_categories else None,
                systemic_skus_by_date=sys_res.systemic_skus_by_date,
                config=cfg,
                log_disabled_features=(store_idx == 0),
            )
            for cand in pipeline_res.candidates:
                evidence_payload = (
                    dict(cand.evidence)
                    if cand.evidence
                    else {
                        "rank": cand.rank,
                        "silent_days": cand.silent_days,
                        "expected_daily": cand.expected_daily,
                        "expected_lost_units": cand.expected_lost_units,
                        "last_on_hand": cand.last_on_hand,
                    }
                )
                all_candidates.append(
                    Candidate(
                        candidate_id=f"cand_{uuid.uuid4().hex[:16]}",
                        candidate_date=cand.candidate_date,
                        store_id=cand.store_id,
                        sku_id=cand.sku_id,
                        score=cand.score,
                        candidate_type=CandidateType(cand.candidate_type),
                        reason=cand.reason,
                        evidence=evidence_payload,
                        onset_earliest=cand.onset_earliest,
                        onset_most_likely=cand.onset_most_likely,
                        cause_hypotheses=list(cand.cause_hypotheses),
                        scope_flag=CandidateScopeFlag(cand.scope_flag),
                        source=source_kind,
                        created_at=now,
                    )
                )
            final_state = pipeline_res.final_state
            if final_state.last_date is not None:
                sku_payloads = final_state.to_sku_payloads(cfg)
                for sku_id, payload in sku_payloads.items():
                    all_filter_states.append(
                        FilterState(
                            store_id=sid,
                            sku_id=sku_id,
                            last_date=final_state.last_date,
                            posterior_phantom=float(payload["posterior_phantom"]),
                            expected_demand=float(payload["expected_demand"]),
                            silent_days=int(payload["silent_days"]),
                            state_payload=payload,
                            source=source_kind,
                            updated_at=now,
                        )
                    )
            if dates and sku_ids:
                dem = pipeline_res.demand_estimate
                assessments = assess_store_detectability(
                    store_id=sid,
                    sku_ids=sku_ids,
                    expected_daily_demand=dem.expected_demand[:, -1],
                    dispersion=dem.dispersion[:, -1],
                    abstain=dem.abstain[:, -1],
                    config=cfg,
                )
                for a in assessments:
                    digest = hashlib.sha256(f"{a.store_id}||{a.sku_id}".encode()).hexdigest()[:24]
                    all_detectability.append(
                        DetectabilityRecord(
                            record_id=f"det_{digest}",
                            store_id=a.store_id,
                            sku_id=a.sku_id,
                            expected_daily_demand=a.expected_daily_demand,
                            days_to_detect=a.days_to_detect,
                            is_blind_spot=a.is_blind_spot,
                            cycle_count_cadence_days=a.cycle_count_cadence_days,
                            source=source_kind,
                            updated_at=now,
                        )
                    )
    finally:
        con.close()

    meta_repo.replace_candidates_for_source(str(source_kind), all_candidates)
    meta_repo.replace_filter_states_for_source(str(source_kind), all_filter_states)
    meta_repo.replace_systemic_issues_for_source(str(source_kind), sys_entities)
    meta_repo.replace_detectability_for_source(str(source_kind), all_detectability)
    return source_kind, all_candidates


def _deterministic_id(prefix: str, key_parts: tuple[str, ...]) -> str:
    digest = hashlib.sha256("||".join(key_parts).encode("utf-8")).hexdigest()[:24]
    return f"{prefix}_{digest}"


def _build_chart_series_points(
    *,
    store_id: str,
    dates: list[date],
    sku_ids: list[str],
    candidate_skus: set[str],
    units_sold: NDArray[np.float64],
    on_hand: NDArray[np.float64],
    on_promo: NDArray[np.bool_],
    posterior_matrix: NDArray[np.float64],
    min_score_date: date,
    max_date: date,
    source_kind: SourceKind,
    lookback_days: int,
) -> list[ChartSeriesPoint]:
    if not candidate_skus or not dates:
        return []
    sku_index = {s: idx for idx, s in enumerate(sku_ids)}
    cutoff = max_date - timedelta(days=max(1, lookback_days))
    points: list[ChartSeriesPoint] = []
    for sku_id in sorted(candidate_skus):
        k_idx = sku_index.get(sku_id)
        if k_idx is None:
            continue
        for d_idx, obs_d in enumerate(dates):
            if obs_d < cutoff or obs_d > max_date:
                continue
            u_val = float(units_sold[k_idx, d_idx])
            oh_val = float(on_hand[k_idx, d_idx])
            post_val = float(posterior_matrix[k_idx, d_idx])
            score_out: float | None = (
                round(post_val, 6) if obs_d >= min_score_date and np.isfinite(post_val) else None
            )
            points.append(
                ChartSeriesPoint(
                    point_id=_deterministic_id(
                        "pt", (str(source_kind), store_id, obs_d.isoformat(), sku_id)
                    ),
                    series_date=obs_d,
                    store_id=store_id,
                    sku_id=sku_id,
                    units_sold=round(u_val, 3) if np.isfinite(u_val) else None,
                    on_hand=round(oh_val, 3) if np.isfinite(oh_val) else None,
                    on_promo=bool(on_promo[k_idx, d_idx]),
                    suspicion_score=score_out,
                    source=source_kind,
                )
            )
    return points


def run_incremental_detection(
    session_factory: sessionmaker[Session],
    *,
    parquet_dir: Path,
    samples_dir: Path,
    use_sample: bool = False,
    target_date: date | None = None,
    only_store_id: str | None = None,
    config: EngineConfig | None = None,
    actor_user_id: str | None = None,
    idempotency_key: str | None = None,
    job_id: str | None = None,
    lock_owner: str | None = None,
    lock_ttl_seconds: int = 120,
    timeout_seconds: float | None = None,
    series_lookback_days: int = 60,
    on_store_committed: Callable[[str], None] | None = None,
) -> DetectionRunOutcome:
    """Execute idempotent, store-locked, checkpointed causal detection from saved filter state."""
    meta_repo = SQLAlchemySystemMetadataRepository(session_factory)
    store_repo = SQLAlchemyStoreRepository(session_factory)
    cfg = config if config is not None else EngineConfig()
    start_ts = datetime.now(UTC)
    start_mono = time.monotonic()

    existing_job: JobRun | None = None
    if job_id is not None:
        existing_job = meta_repo.get_job_run(job_id)
    elif idempotency_key is not None:
        existing_job = meta_repo.get_job_by_idempotency_key(idempotency_key)

    if existing_job is not None and existing_job.status == JobStatus.COMPLETED:
        ckpt = existing_job.checkpoint
        return DetectionRunOutcome(
            source=existing_job.source,
            job_id=existing_job.job_id,
            status=JobStatus.COMPLETED,
            candidates_written=int(ckpt.get("candidates_written", 0)),
            chart_points_written=int(ckpt.get("chart_points_written", 0)),
            stores_completed=tuple(str(s) for s in ckpt.get("stores_completed", [])),
            stores_skipped=tuple(str(s) for s in ckpt.get("stores_skipped", [])),
            target_dates=tuple(date.fromisoformat(str(d)) for d in ckpt.get("target_dates", [])),
        )

    eff_job_id = (
        existing_job.job_id
        if existing_job is not None
        else (job_id or f"job_{uuid.uuid4().hex[:16]}")
    )
    eff_idem = (
        existing_job.idempotency_key
        if existing_job is not None
        else (idempotency_key or f"detect_{uuid.uuid4().hex[:16]}")
    )
    eff_owner = lock_owner or eff_job_id

    con = duckdb.connect(":memory:")
    try:
        if use_sample:
            _load_sample_catalog(samples_dir, meta_repo, start_ts)
            sample_csv = samples_dir / "observations_sample.csv"
            if not sample_csv.is_file():
                raise FileNotFoundError(f"Sample dataset not found: {sample_csv}")
            rel = con.read_csv(str(sample_csv), header=True)
            rel.create_view("obs_source")
            stock_col = "on_hand_eod" if "on_hand_eod" in rel.columns else "on_hand"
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
                    "Run ingest or seed-synthetic first."
                )
            rel = con.read_parquet(file_list)
            rel.create_view("obs_source")
            stock_col = "on_hand_eod" if "on_hand_eod" in rel.columns else "on_hand"
            if real_files and "source" in rel.columns:
                src_vals = {
                    str(r[0])
                    for r in con.execute(
                        "SELECT DISTINCT source FROM obs_source LIMIT 3"
                    ).fetchall()
                }
                if src_vals == {str(SourceKind.SYNTHETIC)}:
                    source_kind = SourceKind.SYNTHETIC

        if target_date is not None:
            con.execute(
                "CREATE OR REPLACE TEMP TABLE obs_causal AS "
                "SELECT * FROM obs_source WHERE CAST(date AS DATE) <= ?",
                [target_date],
            )
        else:
            con.execute("CREATE OR REPLACE TEMP TABLE obs_causal AS SELECT * FROM obs_source")
        obs_table = "obs_causal"

        store_formats = meta_repo.list_store_formats()
        sku_categories = {
            s.sku_id: s.category for s in meta_repo.list_skus() if s.category is not None
        }
        store_ids = [
            str(r[0])
            for r in con.execute(
                "SELECT DISTINCT store_id FROM obs_causal ORDER BY store_id"
            ).fetchall()
        ]
        dates: list[date] = [
            r[0]
            for r in con.execute(
                "SELECT DISTINCT CAST(date AS DATE) AS d FROM obs_causal ORDER BY d"
            ).fetchall()
        ]
        sku_ids = [
            str(r[0])
            for r in con.execute(
                "SELECT DISTINCT sku_id FROM obs_causal ORDER BY sku_id"
            ).fetchall()
        ]
        if target_date is not None and (not dates or dates[-1] > target_date):
            raise ValueError(f"No observations available on or before {target_date.isoformat()}.")
        if only_store_id is not None and only_store_id not in store_ids:
            raise ValueError(f"Store '{only_store_id}' has no observations in target window.")

        target_stores = [only_store_id] if only_store_id is not None else store_ids
        dates_d64 = np.array([d.isoformat() for d in dates], dtype="datetime64[D]")
        skus_arr = np.array(sku_ids, dtype=str)

        job_params: dict[str, object] = {
            "use_sample": use_sample,
            "target_date": target_date.isoformat() if target_date is not None else None,
            "only_store_id": only_store_id,
            "store_count": len(target_stores),
        }
        prev_ckpt = dict(existing_job.checkpoint) if existing_job is not None else {}
        stores_completed: list[str] = [str(s) for s in prev_ckpt.get("stores_completed", [])]
        stores_skipped: list[str] = [str(s) for s in prev_ckpt.get("stores_skipped", [])]
        total_cands = int(prev_ckpt.get("candidates_written", 0))
        total_charts = int(prev_ckpt.get("chart_points_written", 0))
        emitted_dates_seen: set[date] = set()

        def _save_job(status: JobStatus, *, err: str | None = None, finished: bool = False) -> None:
            now_dt = datetime.now(UTC)
            meta_repo.upsert_job_run(
                JobRun(
                    job_id=eff_job_id,
                    job_type="detect",
                    idempotency_key=eff_idem,
                    status=status,
                    params=job_params,
                    checkpoint={
                        "stores_completed": list(stores_completed),
                        "stores_skipped": list(stores_skipped),
                        "candidates_written": total_cands,
                        "chart_points_written": total_charts,
                        "target_dates": sorted(d.isoformat() for d in emitted_dates_seen),
                    },
                    error_message=err[:495] if err else None,
                    actor_user_id=actor_user_id,
                    source=source_kind,
                    started_at=existing_job.started_at if existing_job is not None else start_ts,
                    updated_at=now_dt,
                    finished_at=now_dt if finished else None,
                )
            )

        _save_job(JobStatus.RUNNING)

        accumulator = ChainSignalAccumulator(dates=dates, sku_ids=sku_ids, config=cfg)
        for sid in store_ids:
            u_sold, on_h, _on_p, rec = _load_store_arrays(
                con, sid, dates_d64, skus_arr, stock_col=stock_col, table_name=obs_table
            )
            accumulator.add_store(
                store_format=store_formats.get(sid, "standard"),
                units_sold=u_sold,
                on_hand=on_h,
                recorded=rec,
            )
        chain_signals = accumulator.build()

        sys_acc = SystemicSignalAccumulator(dates=dates, sku_ids=sku_ids, config=cfg)
        for sid in store_ids:
            u_sold, on_h, on_p, rec = _load_store_arrays(
                con, sid, dates_d64, skus_arr, stock_col=stock_col, table_name=obs_table
            )
            post_b, sil_b, oh_b, lost_b, elig_b = collect_store_morning_systemic_inputs(
                dates=dates,
                sku_ids=sku_ids,
                store_format=store_formats.get(sid, "standard"),
                units_sold=u_sold,
                on_hand=on_h,
                recorded=rec,
                on_promo=on_p,
                chain_signals=chain_signals,
                config=cfg,
            )
            sys_acc.add_store(
                store_id=sid,
                recorded=rec,
                units_sold=u_sold,
                on_hand=on_h,
                posterior_before_day=post_b,
                silent_days_before_day=sil_b,
                last_on_hand_before_day=oh_b,
                expected_lost_before_day=lost_b,
                eligible_mask=elig_b,
            )
        sys_res = sys_acc.build()
        sys_entities = [
            SystemicIssue(
                issue_id=_deterministic_id(
                    "sys", (str(source_kind), iss.issue_date.isoformat(), iss.sku_id)
                ),
                issue_date=iss.issue_date,
                sku_id=iss.sku_id,
                affected_store_ids=iss.affected_store_ids,
                affected_store_count=iss.affected_store_count,
                onset_date=iss.onset_date,
                estimated_lost_units=iss.estimated_lost_units,
                summary=iss.summary,
                source=source_kind,
                created_at=start_ts,
            )
            for iss in sys_res.issues
        ]

        try:
            for store_idx, sid in enumerate(target_stores):
                if (
                    timeout_seconds is not None
                    and (time.monotonic() - start_mono) > timeout_seconds
                ):
                    msg = (
                        f"Detection job timed out after {timeout_seconds:.2f}s before store {sid}."
                    )
                    _save_job(JobStatus.TIMED_OUT, err=msg, finished=True)
                    raise JobTimeoutError(msg)

                store_scope = Scope(
                    user_id=actor_user_id or "system_detector",
                    role=Role.ADMIN,
                    allowed_store_ids=frozenset({sid}),
                )
                saved_states = store_repo.list_filter_states(store_scope, store_id=sid)
                saved_last_date = max((fs.last_date for fs in saved_states), default=None)

                if target_date is not None:
                    if saved_last_date is not None and saved_last_date >= target_date:
                        if sid not in stores_skipped and sid not in stores_completed:
                            stores_skipped.append(sid)
                        emitted_dates_seen.add(target_date)
                        _save_job(JobStatus.RUNNING)
                        continue
                    emit_set = frozenset({target_date})
                    max_emit = target_date
                    min_emit = target_date
                else:
                    new_dates = [d for d in dates if saved_last_date is None or d > saved_last_date]
                    if not new_dates:
                        if sid not in stores_skipped and sid not in stores_completed:
                            stores_skipped.append(sid)
                        if dates:
                            emitted_dates_seen.add(dates[-1])
                        _save_job(JobStatus.RUNNING)
                        continue
                    emit_set = frozenset(new_dates)
                    max_emit = max(new_dates)
                    min_emit = min(new_dates)

                acquired = meta_repo.acquire_store_lock(
                    store_id=sid,
                    lock_owner=eff_owner,
                    now=datetime.now(UTC),
                    ttl_seconds=lock_ttl_seconds,
                )
                if not acquired:
                    raise StoreLockBusyError(f"Store '{sid}' lock is held by another running job.")

                try:
                    if (
                        timeout_seconds is not None
                        and (time.monotonic() - start_mono) > timeout_seconds
                    ):
                        msg = (
                            f"Detection job timed out after {timeout_seconds:.2f}s in store {sid}."
                        )
                        _save_job(JobStatus.TIMED_OUT, err=msg, finished=True)
                        raise JobTimeoutError(msg)

                    initial_state: FilterDayState | None = None
                    if saved_states and saved_last_date is not None:
                        payloads_by_sku = {fs.sku_id: fs.state_payload for fs in saved_states}
                        initial_state = FilterDayState.from_sku_payloads(
                            sku_ids,
                            payloads_by_sku,
                            last_date=saved_last_date,
                            config=cfg,
                        )

                    active_verdicts = store_repo.list_active_verdicts(
                        store_scope,
                        store_id=sid,
                        up_to_date=max_emit - timedelta(days=1),
                    )
                    effective_verdicts = resolve_effective_verdicts(active_verdicts)
                    suppressed_by_date: dict[date, set[str]] = {}
                    for d_emit in emit_set:
                        sup: set[str] = set()
                        for (v_sku, v_date), verd in effective_verdicts.items():
                            if verd.reason_code == VerdictReasonCode.SKIPPED:
                                continue
                            if (d_emit - timedelta(days=cfg.recheck_days)) <= v_date < d_emit:
                                sup.add(v_sku)
                        if sup:
                            suppressed_by_date[d_emit] = sup

                    if initial_state is not None and saved_last_date is not None:
                        sku_idx_map = {s: i for i, s in enumerate(sku_ids)}
                        for (v_sku, v_date), verd in effective_verdicts.items():
                            if verd.reason_code == VerdictReasonCode.SKIPPED:
                                continue
                            if v_date == saved_last_date and v_sku in sku_idx_map:
                                k_i = sku_idx_map[v_sku]
                                if initial_state.silent_days[k_i] > 0:
                                    initial_state.log_odds[k_i] = initial_state.reset_log_odds
                                    if initial_state.unclipped_log_odds is not None:
                                        initial_state.unclipped_log_odds[k_i] = (
                                            initial_state.reset_log_odds
                                        )
                                    initial_state.silent_days[k_i] = 0
                                    if initial_state.cum_demand_lost is not None:
                                        initial_state.cum_demand_lost[k_i] = 0.0

                    u_sold, on_h, on_p, rec = _load_store_arrays(
                        con, sid, dates_d64, skus_arr, stock_col=stock_col, table_name=obs_table
                    )
                    pipeline_res = run_store_pipeline(
                        store_id=sid,
                        dates=dates,
                        sku_ids=sku_ids,
                        units_sold=u_sold,
                        on_hand=on_h,
                        recorded=rec,
                        on_promo=on_p,
                        store_format=store_formats.get(sid, "standard"),
                        chain_signals=chain_signals,
                        sku_categories=sku_categories if sku_categories else None,
                        initial_state=initial_state,
                        emit_dates=emit_set,
                        suppressed_skus_by_date=suppressed_by_date if suppressed_by_date else None,
                        systemic_skus_by_date=sys_res.systemic_skus_by_date,
                        config=cfg,
                        log_disabled_features=(store_idx == 0),
                    )

                    now_commit = datetime.now(UTC)
                    store_candidates: list[Candidate] = []
                    cand_skus: set[str] = set()
                    for cand in pipeline_res.candidates:
                        cand_skus.add(cand.sku_id)
                        evidence_payload = (
                            dict(cand.evidence)
                            if cand.evidence
                            else {
                                "rank": cand.rank,
                                "silent_days": cand.silent_days,
                                "expected_daily": cand.expected_daily,
                                "expected_lost_units": cand.expected_lost_units,
                                "last_on_hand": cand.last_on_hand,
                            }
                        )
                        store_candidates.append(
                            Candidate(
                                candidate_id=_deterministic_id(
                                    "cand",
                                    (
                                        str(source_kind),
                                        sid,
                                        cand.candidate_date.isoformat(),
                                        cand.sku_id,
                                    ),
                                ),
                                candidate_date=cand.candidate_date,
                                store_id=cand.store_id,
                                sku_id=cand.sku_id,
                                score=cand.score,
                                candidate_type=CandidateType(cand.candidate_type),
                                reason=cand.reason,
                                evidence=evidence_payload,
                                onset_earliest=cand.onset_earliest,
                                onset_most_likely=cand.onset_most_likely,
                                cause_hypotheses=list(cand.cause_hypotheses),
                                scope_flag=CandidateScopeFlag(cand.scope_flag),
                                source=source_kind,
                                created_at=now_commit,
                            )
                        )

                    chart_min_score = dates[0] if initial_state is None and dates else min_emit
                    chart_points = _build_chart_series_points(
                        store_id=sid,
                        dates=dates,
                        sku_ids=sku_ids,
                        candidate_skus=cand_skus,
                        units_sold=u_sold,
                        on_hand=on_h,
                        on_promo=on_p,
                        posterior_matrix=pipeline_res.replay.posterior_phantom,
                        min_score_date=chart_min_score,
                        max_date=max_emit,
                        source_kind=source_kind,
                        lookback_days=series_lookback_days,
                    )

                    store_filter_states: list[FilterState] = []
                    final_state = pipeline_res.final_state
                    if final_state.last_date is not None:
                        sku_payloads = final_state.to_sku_payloads(cfg)
                        for kid, payload in sku_payloads.items():
                            clean_payload = dict(payload)
                            clean_payload["reset_queued"] = False
                            store_filter_states.append(
                                FilterState(
                                    store_id=sid,
                                    sku_id=kid,
                                    last_date=final_state.last_date,
                                    posterior_phantom=float(clean_payload["posterior_phantom"]),
                                    expected_demand=float(clean_payload["expected_demand"]),
                                    silent_days=int(clean_payload["silent_days"]),
                                    state_payload=clean_payload,
                                    source=source_kind,
                                    updated_at=now_commit,
                                )
                            )

                    store_detectability: list[DetectabilityRecord] = []
                    if dates and sku_ids:
                        dem = pipeline_res.demand_estimate
                        assessments = assess_store_detectability(
                            store_id=sid,
                            sku_ids=sku_ids,
                            expected_daily_demand=dem.expected_demand[:, -1],
                            dispersion=dem.dispersion[:, -1],
                            abstain=dem.abstain[:, -1],
                            config=cfg,
                        )
                        for a in assessments:
                            store_detectability.append(
                                DetectabilityRecord(
                                    record_id=_deterministic_id("det", (a.store_id, a.sku_id)),
                                    store_id=a.store_id,
                                    sku_id=a.sku_id,
                                    expected_daily_demand=a.expected_daily_demand,
                                    days_to_detect=a.days_to_detect,
                                    is_blind_spot=a.is_blind_spot,
                                    cycle_count_cadence_days=a.cycle_count_cadence_days,
                                    source=source_kind,
                                    updated_at=now_commit,
                                )
                            )

                    meta_repo.save_store_detection_step(
                        store_id=sid,
                        source=str(source_kind),
                        target_dates=sorted(emit_set),
                        candidates=store_candidates,
                        chart_points=chart_points,
                        filter_states=store_filter_states,
                        detectability_records=store_detectability,
                    )

                    if sid not in stores_completed:
                        stores_completed.append(sid)
                    total_cands += len(store_candidates)
                    total_charts += len(chart_points)
                    emitted_dates_seen.update(emit_set)
                    _save_job(JobStatus.RUNNING)
                finally:
                    meta_repo.release_store_lock(store_id=sid, lock_owner=eff_owner)

                if on_store_committed is not None:
                    on_store_committed(sid)

            if only_store_id is None:
                meta_repo.replace_systemic_issues_for_source(str(source_kind), sys_entities)

            _save_job(JobStatus.COMPLETED, finished=True)
            return DetectionRunOutcome(
                source=source_kind,
                job_id=eff_job_id,
                status=JobStatus.COMPLETED,
                candidates_written=total_cands,
                chart_points_written=total_charts,
                stores_completed=tuple(stores_completed),
                stores_skipped=tuple(stores_skipped),
                target_dates=tuple(sorted(emitted_dates_seen)),
            )
        except JobTimeoutError:
            raise
        except StoreLockBusyError as exc:
            _save_job(JobStatus.FAILED, err=str(exc), finished=True)
            raise
        except BaseException as exc:
            _save_job(
                JobStatus.INTERRUPTED,
                err=f"{type(exc).__name__}: interrupted mid-run",
                finished=False,
            )
            raise
    finally:
        con.close()
