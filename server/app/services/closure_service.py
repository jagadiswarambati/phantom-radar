"""Service orchestration for fix closure, undo window, recovery tracking, and weekly digest."""

from __future__ import annotations

import uuid
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

from engine.closure import (
    RecoveryObservation,
    RecoverySummary,
    StoreHealthDigest,
    compute_reorder_quantity,
    compute_weekly_store_health,
    reset_filter_payload_for_fix,
    summarize_recovery,
)
from engine.config import EngineConfig
from sqlalchemy.orm import Session, sessionmaker

from app.domain.models import (
    AuditEntry,
    FilterState,
    RecoveryTracking,
    ReorderSuggestion,
    SourceKind,
    StockAdjustment,
    StoreHealthWeekly,
    Verdict,
    VerdictReasonCode,
)
from app.domain.scope import Scope, role_seniority_rank
from app.repositories.base import (
    AtomicVerdictOutcome,
    AuditRepository,
    EntityMissingError,
    IdempotencyConflictError,
    ScopeError,
    StoreScopedRepository,
)
from app.repositories.sqlite import SQLAlchemyAuditRepository, SQLAlchemyStoreRepository
from app.security.audit import GENESIS_PREV_HASH, compute_audit_hash
from app.security.audit import append_audit_event as _append_audit


class UndoWindowExpiredError(ValueError):
    """Raised when an undo request occurs after the configured undo window."""


@dataclass(frozen=True)
class ClosureOutcome:
    """Result of recording a manager verification verdict and optional phantom closure."""

    verdict: Verdict
    stock_adjustment: StockAdjustment | None
    reorder_suggestion: ReorderSuggestion | None
    filter_state: FilterState | None
    audit_entries: tuple[AuditEntry, ...]


@dataclass(frozen=True)
class UndoOutcome:
    """Result of reversing a confirmed verdict within the configured undo window."""

    verdict_id: str
    reverted_adjustment: StockAdjustment | None
    restored_filter_state: FilterState | None
    audit_entry: AuditEntry


@dataclass(frozen=True)
class ExposedRecoveryReport:
    """Public recovery report enforcing the minimum confirmed-fix disclosure gate."""

    summary: RecoverySummary
    exposed_records: tuple[RecoveryTracking, ...]


@dataclass(frozen=True)
class WeeklyHealthResult:
    """Persisted weekly store-health row plus digest narrative."""

    record: StoreHealthWeekly
    digest: StoreHealthDigest


def _reverted_verdict_ids(audit_repo: AuditRepository) -> set[str]:
    entries = audit_repo.list_entries(limit=100_000)
    return {
        str(e.target_id)
        for e in entries
        if e.action == "closure.undone" and e.target_type == "verdict"
    }


def record_verdict_and_close(
    *,
    scope: Scope,
    store_repo: StoreScopedRepository,
    audit_repo: AuditRepository,
    store_id: str,
    sku_id: str,
    verdict_date: date,
    reason_code: VerdictReasonCode,
    idempotency_key: str,
    previous_on_hand: float,
    new_on_hand: float | None = None,
    expected_daily_demand: float | None = None,
    lead_time_days: int | None = None,
    notes: str | None = None,
    source: SourceKind = SourceKind.SYNTHETIC,
    now: datetime | None = None,
    config: EngineConfig | None = None,
) -> ClosureOutcome:
    """Record verdict; if confirmed phantom, adjust stock, reset filter, and suggest reorder."""
    cfg = config if config is not None else EngineConfig()
    ts = now if now is not None else datetime.now(UTC)

    verdict = Verdict(
        verdict_id=f"verd_{uuid.uuid4().hex[:16]}",
        verdict_date=verdict_date,
        store_id=store_id,
        sku_id=sku_id,
        user_id=scope.user_id,
        user_role=scope.role,
        reason_code=reason_code,
        idempotency_key=idempotency_key,
        notes=notes,
        source=source,
        created_at=ts,
    )
    store_repo.append_verdict(scope, verdict)
    audit_entries: list[AuditEntry] = [
        _append_audit(
            audit_repo,
            actor_user_id=scope.user_id,
            action="verdict.recorded",
            target_type="verdict",
            target_id=verdict.verdict_id,
            details={
                "store_id": store_id,
                "sku_id": sku_id,
                "reason_code": str(reason_code),
                "verdict_date": verdict_date.isoformat(),
            },
            source=source,
            now=ts,
        )
    ]

    if reason_code != VerdictReasonCode.FOUND_PHANTOM:
        return ClosureOutcome(
            verdict=verdict,
            stock_adjustment=None,
            reorder_suggestion=None,
            filter_state=None,
            audit_entries=tuple(audit_entries),
        )

    eff_new_oh = 0.0 if new_on_hand is None else float(new_on_hand)
    existing_states = [
        fs for fs in store_repo.list_filter_states(scope, store_id=store_id) if fs.sku_id == sku_id
    ]
    prev_fs = existing_states[0] if existing_states else None
    eff_expected = (
        float(expected_daily_demand)
        if expected_daily_demand is not None
        else (prev_fs.expected_demand if prev_fs is not None else 0.0)
    )

    adjustment = store_repo.save_stock_adjustment(
        scope,
        StockAdjustment(
            adjustment_id=f"adj_{uuid.uuid4().hex[:16]}",
            verdict_id=verdict.verdict_id,
            adjustment_date=verdict_date,
            store_id=store_id,
            sku_id=sku_id,
            previous_on_hand=float(previous_on_hand),
            new_on_hand=eff_new_oh,
            is_reverted=False,
            source=source,
            created_at=ts,
        ),
    )

    reset_payload, prev_payload_snapshot = reset_filter_payload_for_fix(
        sku_id=sku_id,
        state_payload=prev_fs.state_payload if prev_fs is not None else None,
        reset_date=verdict_date,
        new_on_hand=eff_new_oh,
        expected_daily_demand=eff_expected,
        config=cfg,
    )
    reset_fs = store_repo.save_filter_state(
        scope,
        FilterState(
            store_id=store_id,
            sku_id=sku_id,
            last_date=verdict_date,
            posterior_phantom=float(reset_payload["posterior_phantom"]),
            expected_demand=float(reset_payload["expected_demand"]),
            silent_days=0,
            state_payload=reset_payload,
            source=source,
            updated_at=ts,
        ),
    )

    reorder_plan = compute_reorder_quantity(
        expected_daily_demand=eff_expected,
        lead_time_days=lead_time_days,
        config=cfg,
    )
    suggestion = store_repo.save_reorder_suggestion(
        scope,
        ReorderSuggestion(
            suggestion_id=f"reord_{uuid.uuid4().hex[:16]}",
            verdict_id=verdict.verdict_id,
            suggestion_date=verdict_date,
            store_id=store_id,
            sku_id=sku_id,
            expected_daily_demand=reorder_plan.expected_daily_demand,
            lead_time_days=reorder_plan.lead_time_days,
            suggested_qty=reorder_plan.suggested_qty,
            source=source,
            created_at=ts,
        ),
    )

    prev_state_snapshot = (
        {
            "exists": True,
            "store_id": prev_fs.store_id,
            "sku_id": prev_fs.sku_id,
            "last_date": prev_fs.last_date.isoformat(),
            "posterior_phantom": prev_fs.posterior_phantom,
            "expected_demand": prev_fs.expected_demand,
            "silent_days": prev_fs.silent_days,
            "state_payload": prev_payload_snapshot,
            "source": str(prev_fs.source),
        }
        if prev_fs is not None
        else {"exists": False}
    )
    audit_entries.append(
        _append_audit(
            audit_repo,
            actor_user_id=scope.user_id,
            action="closure.confirmed",
            target_type="verdict",
            target_id=verdict.verdict_id,
            details={
                "store_id": store_id,
                "sku_id": sku_id,
                "adjustment_id": adjustment.adjustment_id,
                "suggestion_id": suggestion.suggestion_id,
                "lead_time_assumption_days": reorder_plan.lead_time_days,
                "prev_filter_state": prev_state_snapshot,
            },
            source=source,
            now=ts,
        )
    )
    return ClosureOutcome(
        verdict=verdict,
        stock_adjustment=adjustment,
        reorder_suggestion=suggestion,
        filter_state=reset_fs,
        audit_entries=tuple(audit_entries),
    )


def undo_verdict_closure(
    *,
    scope: Scope,
    store_repo: StoreScopedRepository,
    audit_repo: AuditRepository,
    verdict_id: str,
    now: datetime | None = None,
    config: EngineConfig | None = None,
) -> UndoOutcome:
    """Reverse stock adjustment & filter reset within undo window without mutating verdicts."""
    cfg = config if config is not None else EngineConfig()
    ts = now if now is not None else datetime.now(UTC)

    verdict = store_repo.get_verdict(scope, verdict_id)
    if verdict is None:
        raise ValueError(f"Verdict '{verdict_id}' not found within Scope.")

    if verdict_id in _reverted_verdict_ids(audit_repo):
        raise ValueError(f"Verdict '{verdict_id}' has already been undone.")

    max_delta = timedelta(hours=max(1, int(cfg.closure_undo_window_hours)))
    if ts - verdict.created_at > max_delta:
        raise UndoWindowExpiredError(
            f"Undo window ({cfg.closure_undo_window_hours}h) expired for verdict '{verdict_id}'."
        )

    entries = audit_repo.list_entries(limit=100_000)
    closure_entry = next(
        (
            e
            for e in reversed(entries)
            if e.action == "closure.confirmed"
            and e.target_type == "verdict"
            and e.target_id == verdict_id
        ),
        None,
    )

    reverted_adj: StockAdjustment | None = None
    adj_candidates = [
        a
        for a in store_repo.list_stock_adjustments(scope, store_id=verdict.store_id)
        if a.verdict_id == verdict_id and not a.is_reverted
    ]
    for adj in adj_candidates:
        reverted_adj = store_repo.mark_stock_adjustment_reverted(scope, adj.adjustment_id)

    restored_fs: FilterState | None = None
    if closure_entry is not None:
        snap = closure_entry.details.get("prev_filter_state")
        if isinstance(snap, dict) and snap.get("exists") is True:
            restored_fs = store_repo.save_filter_state(
                scope,
                FilterState(
                    store_id=str(snap["store_id"]),
                    sku_id=str(snap["sku_id"]),
                    last_date=date.fromisoformat(str(snap["last_date"])),
                    posterior_phantom=float(snap["posterior_phantom"]),
                    expected_demand=float(snap["expected_demand"]),
                    silent_days=int(snap["silent_days"]),
                    state_payload=dict(snap["state_payload"]),
                    source=SourceKind(str(snap["source"])),
                    updated_at=ts,
                ),
            )

    undo_audit = _append_audit(
        audit_repo,
        actor_user_id=scope.user_id,
        action="closure.undone",
        target_type="verdict",
        target_id=verdict_id,
        details={
            "store_id": verdict.store_id,
            "sku_id": verdict.sku_id,
            "reverted_adjustment_id": (
                reverted_adj.adjustment_id if reverted_adj is not None else None
            ),
            "filter_state_restored": restored_fs is not None,
        },
        source=verdict.source,
        now=ts,
    )
    return UndoOutcome(
        verdict_id=verdict_id,
        reverted_adjustment=reverted_adj,
        restored_filter_state=restored_fs,
        audit_entry=undo_audit,
    )


def record_post_fix_recovery(
    *,
    scope: Scope,
    store_repo: StoreScopedRepository,
    audit_repo: AuditRepository,
    verdict_id: str,
    window_days: int,
    observed_units: float,
    expected_units: float,
    now: datetime | None = None,
) -> RecoveryTracking:
    """Persist post-fix sales vs expected demand for an active confirmed phantom fix."""
    ts = now if now is not None else datetime.now(UTC)
    verdict = store_repo.get_verdict(scope, verdict_id)
    if verdict is None:
        raise ValueError(f"Verdict '{verdict_id}' not found within Scope.")
    if verdict.reason_code != VerdictReasonCode.FOUND_PHANTOM:
        raise ValueError("Recovery tracking applies only to confirmed phantom verdicts.")
    if verdict_id in _reverted_verdict_ids(audit_repo):
        raise ValueError(f"Cannot track recovery for undone verdict '{verdict_id}'.")

    ratio = (
        round(max(0.0, float(observed_units)) / float(expected_units), 4)
        if expected_units > 0.0
        else None
    )
    record = RecoveryTracking(
        tracking_id=f"rec_{verdict_id}",
        verdict_id=verdict_id,
        store_id=verdict.store_id,
        sku_id=verdict.sku_id,
        fix_date=verdict.verdict_date,
        window_days=max(1, int(window_days)),
        observed_units=round(max(0.0, float(observed_units)), 4),
        expected_units=round(max(0.0, float(expected_units)), 4),
        recovery_ratio=ratio,
        source=verdict.source,
        updated_at=ts,
    )
    return store_repo.save_recovery_tracking(scope, record)


def get_recovery_report(
    *,
    scope: Scope,
    store_repo: StoreScopedRepository,
    audit_repo: AuditRepository,
    store_id: str | None = None,
    min_required_fixes: int | None = None,
    config: EngineConfig | None = None,
) -> ExposedRecoveryReport:
    """Return measured recovery summary; hides recovery values below min confirmed fixes."""
    reverted = _reverted_verdict_ids(audit_repo)
    records = [
        r
        for r in store_repo.list_recovery_tracking(scope, store_id=store_id)
        if r.verdict_id not in reverted
    ]
    obs = [
        RecoveryObservation(
            verdict_id=r.verdict_id,
            observed_units=r.observed_units,
            expected_units=r.expected_units,
            window_days=r.window_days,
            recovery_ratio=(r.recovery_ratio if r.recovery_ratio is not None else 0.0),
        )
        for r in records
    ]
    summary = summarize_recovery(
        obs,
        min_required_fixes=min_required_fixes,
        config=config,
    )
    if summary.is_gated:
        return ExposedRecoveryReport(summary=summary, exposed_records=())
    return ExposedRecoveryReport(summary=summary, exposed_records=tuple(records))


def generate_weekly_store_health(
    *,
    scope: Scope,
    store_repo: StoreScopedRepository,
    audit_repo: AuditRepository,
    store_id: str,
    week_start: date,
    source: SourceKind = SourceKind.SYNTHETIC,
    now: datetime | None = None,
    config: EngineConfig | None = None,
) -> WeeklyHealthResult:
    """Aggregate weekly store health (estimated phantom rate + CI, trend, causes, blind spots)."""
    cfg = config if config is not None else EngineConfig()
    ts = now if now is not None else datetime.now(UTC)
    if not scope.allows_store(store_id):
        raise ValueError(f"Store '{store_id}' is outside Scope.")

    week_end = week_start + timedelta(days=6)
    reverted = _reverted_verdict_ids(audit_repo)

    verdicts = [
        v
        for v in store_repo.list_verdicts(scope, store_id=store_id)
        if week_start <= v.verdict_date <= week_end
        and v.verdict_id not in reverted
        and v.reason_code != VerdictReasonCode.SKIPPED
    ]
    checked = len(verdicts)
    confirmed = sum(1 for v in verdicts if v.reason_code == VerdictReasonCode.FOUND_PHANTOM)

    # Prior week rate from stored weekly summaries if available
    prior_week_start = week_start - timedelta(days=7)
    prior_rows = [
        w
        for w in store_repo.list_store_health_weekly(scope, store_id=store_id)
        if w.week_start == prior_week_start
    ]
    prior_rate = prior_rows[0].phantom_rate_estimate if prior_rows else None

    # Top cause hypothesis mix from store candidates in [week_start, week_end]
    cands = [
        c
        for c in store_repo.list_candidates(scope, store_id=store_id)
        if week_start <= c.candidate_date <= week_end
    ]
    cause_counter: Counter[str] = Counter()
    confirmed_keys = {
        (v.verdict_date, v.sku_id)
        for v in verdicts
        if v.reason_code == VerdictReasonCode.FOUND_PHANTOM
    }
    target_cands = [c for c in cands if (c.candidate_date, c.sku_id) in confirmed_keys] or cands
    for cand in target_cands:
        if cand.cause_hypotheses:
            top_cause = str(cand.cause_hypotheses[0].get("cause") or "").strip()
            if top_cause:
                cause_counter[top_cause] += 1
        elif cand.candidate_type:
            cause_counter[str(cand.candidate_type)] += 1

    blind_spots = sum(
        1 for d in store_repo.list_detectability(scope, store_id=store_id) if d.is_blind_spot
    )

    digest = compute_weekly_store_health(
        week_start=week_start,
        store_id=store_id,
        total_checked=checked,
        confirmed_phantom=confirmed,
        prior_week_rate=prior_rate,
        cause_counts=dict(cause_counter),
        blind_spot_count=blind_spots,
        config=cfg,
    )
    record = store_repo.save_store_health_weekly(
        scope,
        StoreHealthWeekly(
            health_id=f"hlth_{store_id}_{week_start.isoformat()}",
            week_start=week_start,
            store_id=store_id,
            phantom_rate_estimate=digest.phantom_rate_estimate,
            phantom_rate_ci_low=digest.phantom_rate_ci_low,
            phantom_rate_ci_high=digest.phantom_rate_ci_high,
            trend_delta=digest.trend_delta,
            cause_mix=dict(digest.cause_mix),
            blind_spot_count=digest.blind_spot_count,
            source=source,
            created_at=ts,
        ),
    )
    return WeeklyHealthResult(record=record, digest=digest)


def record_verdict_atomic_service(
    *,
    scope: Scope,
    store_repo: StoreScopedRepository,
    store_id: str,
    sku_id: str,
    verdict_date: date,
    reason_code: VerdictReasonCode,
    idempotency_key: str,
    previous_on_hand: float,
    new_on_hand: float | None = None,
    expected_daily_demand: float | None = None,
    lead_time_days: int | None = None,
    notes: str | None = None,
    source: SourceKind = SourceKind.REAL,
    now: datetime | None = None,
    config: EngineConfig | None = None,
) -> AtomicVerdictOutcome:
    """Persist verdict + phantom-only adjustment, reset, and audit in one transaction."""
    cfg = config if config is not None else EngineConfig()
    ts = now if now is not None else datetime.now(UTC)

    verdict = Verdict(
        verdict_id=f"verd_{uuid.uuid4().hex[:16]}",
        verdict_date=verdict_date,
        store_id=store_id,
        sku_id=sku_id,
        user_id=scope.user_id,
        user_role=scope.role,
        reason_code=reason_code,
        idempotency_key=idempotency_key,
        notes=notes,
        source=source,
        created_at=ts,
    )

    def _build_closure(
        prev_fs: FilterState | None,
    ) -> tuple[StockAdjustment, ReorderSuggestion, FilterState, dict[str, Any]]:
        eff_new_oh = 0.0 if new_on_hand is None else float(new_on_hand)
        eff_expected = (
            float(expected_daily_demand)
            if expected_daily_demand is not None
            else (prev_fs.expected_demand if prev_fs is not None else 0.0)
        )
        adjustment = StockAdjustment(
            adjustment_id=f"adj_{uuid.uuid4().hex[:16]}",
            verdict_id=verdict.verdict_id,
            adjustment_date=verdict_date,
            store_id=store_id,
            sku_id=sku_id,
            previous_on_hand=float(previous_on_hand),
            new_on_hand=eff_new_oh,
            is_reverted=False,
            source=source,
            created_at=ts,
        )
        reset_payload, prev_payload_snapshot = reset_filter_payload_for_fix(
            sku_id=sku_id,
            state_payload=prev_fs.state_payload if prev_fs is not None else None,
            reset_date=verdict_date,
            new_on_hand=eff_new_oh,
            expected_daily_demand=eff_expected,
            config=cfg,
        )
        reset_payload["reset_queued"] = True
        reset_fs = FilterState(
            store_id=store_id,
            sku_id=sku_id,
            last_date=verdict_date,
            posterior_phantom=float(reset_payload["posterior_phantom"]),
            expected_demand=float(reset_payload["expected_demand"]),
            silent_days=0,
            state_payload=reset_payload,
            source=source,
            updated_at=ts,
        )
        reorder_plan = compute_reorder_quantity(
            expected_daily_demand=eff_expected,
            lead_time_days=lead_time_days,
            config=cfg,
        )
        suggestion = ReorderSuggestion(
            suggestion_id=f"reord_{uuid.uuid4().hex[:16]}",
            verdict_id=verdict.verdict_id,
            suggestion_date=verdict_date,
            store_id=store_id,
            sku_id=sku_id,
            expected_daily_demand=reorder_plan.expected_daily_demand,
            lead_time_days=reorder_plan.lead_time_days,
            suggested_qty=reorder_plan.suggested_qty,
            source=source,
            created_at=ts,
        )
        prev_state_snapshot = (
            {
                "exists": True,
                "store_id": prev_fs.store_id,
                "sku_id": prev_fs.sku_id,
                "last_date": prev_fs.last_date.isoformat(),
                "posterior_phantom": prev_fs.posterior_phantom,
                "expected_demand": prev_fs.expected_demand,
                "silent_days": prev_fs.silent_days,
                "state_payload": prev_payload_snapshot,
                "source": str(prev_fs.source),
            }
            if prev_fs is not None
            else {"exists": False}
        )
        details: dict[str, Any] = {
            "store_id": store_id,
            "sku_id": sku_id,
            "adjustment_id": adjustment.adjustment_id,
            "suggestion_id": suggestion.suggestion_id,
            "state_reset_queued": True,
            "lead_time_assumption_days": reorder_plan.lead_time_days,
            "prev_filter_state": prev_state_snapshot,
        }
        return adjustment, suggestion, reset_fs, details

    return store_repo.record_verdict_atomic(
        scope,
        verdict=verdict,
        build_phantom_closure=(
            _build_closure if reason_code == VerdictReasonCode.FOUND_PHANTOM else None
        ),
        compute_audit_hash_fn=compute_audit_hash,
        genesis_prev_hash=GENESIS_PREV_HASH,
    )


def resolve_effective_verdicts(verdicts: Sequence[Verdict]) -> dict[tuple[str, date], Verdict]:
    """Resolve conflicting verdicts per `(sku_id, verdict_date)`: highest role, then latest."""
    winners: dict[tuple[str, date], Verdict] = {}

    def _key(v: Verdict) -> tuple[int, datetime, str]:
        ts = v.created_at if v.created_at.tzinfo is not None else v.created_at.replace(tzinfo=UTC)
        return (role_seniority_rank(v.user_role), ts, v.verdict_id)

    for v in verdicts:
        target = (v.sku_id, v.verdict_date)
        current = winners.get(target)
        if current is None or _key(v) > _key(current):
            winners[target] = v
    return winners


def build_weekly_digest_text(results: Sequence[WeeklyHealthResult]) -> str:
    """Render plain-English weekly digest across stores (marked explicitly as estimates)."""
    if not results:
        return "Weekly Store Health Digest (Estimates): no weekly store summaries available."
    lines = ["Weekly Store Health Digest (Estimates):"]
    for res in results:
        d = res.digest
        lines.append(f"- {d.digest_summary}")
    return "\n".join(lines)


class ClosureService:
    """Thin API-facing facade over single-transaction verdict closure, listing, and undo."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._store_repo = SQLAlchemyStoreRepository(session_factory)
        self._audit_repo = SQLAlchemyAuditRepository(session_factory)

    def record_verdict(
        self,
        *,
        scope: Scope,
        store_id: str,
        sku_id: str,
        verdict_date: date,
        reason_code: VerdictReasonCode,
        idempotency_key: str,
        previous_on_hand: float,
        new_on_hand: float | None = None,
        expected_daily_demand: float | None = None,
        lead_time_days: int | None = None,
        notes: str | None = None,
        source: SourceKind = SourceKind.REAL,
    ) -> AtomicVerdictOutcome:
        """Persist verdict and atomic phantom-only adjustment/state-reset/reorder/audit."""
        return record_verdict_atomic_service(
            scope=scope,
            store_repo=self._store_repo,
            store_id=store_id,
            sku_id=sku_id,
            verdict_date=verdict_date,
            reason_code=reason_code,
            idempotency_key=idempotency_key,
            previous_on_hand=previous_on_hand,
            new_on_hand=new_on_hand,
            expected_daily_demand=expected_daily_demand,
            lead_time_days=lead_time_days,
            notes=notes,
            source=source,
        )

    def list_verdicts(
        self,
        scope: Scope,
        *,
        store_id: str,
        sku_id: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Verdict]:
        """List verdicts strictly scoped to `store_id`."""
        if not scope.allows_store(store_id):
            raise ScopeError(f"Caller scope does not grant access to store '{store_id}'.")
        return self._store_repo.list_verdicts(
            scope,
            store_id=store_id,
            sku_id=sku_id,
            limit=limit,
            offset=offset,
        )

    def list_effective_verdicts(
        self,
        scope: Scope,
        *,
        store_id: str,
        up_to_date: date | None = None,
    ) -> dict[tuple[str, date], Verdict]:
        """Return conflict-resolved active verdict per `(sku_id, verdict_date)` for `store_id`."""
        if not scope.allows_store(store_id):
            raise ScopeError(f"Caller scope does not grant access to store '{store_id}'.")
        active = self._store_repo.list_active_verdicts(
            scope,
            store_id=store_id,
            up_to_date=up_to_date,
        )
        return resolve_effective_verdicts(active)

    def undo_verdict(self, *, scope: Scope, store_id: str, verdict_id: str) -> UndoOutcome:
        """Undo a confirmed phantom verdict within the configured undo window."""
        if not scope.allows_store(store_id):
            raise ScopeError(f"Caller scope does not grant access to store '{store_id}'.")
        existing = self._store_repo.get_verdict(scope, verdict_id)
        if existing is None or existing.store_id != store_id:
            raise EntityMissingError(f"Verdict '{verdict_id}' not found for store '{store_id}'.")
        return undo_verdict_closure(
            scope=scope,
            store_repo=self._store_repo,
            audit_repo=self._audit_repo,
            verdict_id=verdict_id,
        )


__all__ = [
    "ClosureOutcome",
    "ClosureService",
    "EntityMissingError",
    "ExposedRecoveryReport",
    "IdempotencyConflictError",
    "ScopeError",
    "UndoOutcome",
    "UndoWindowExpiredError",
    "WeeklyHealthResult",
    "build_weekly_digest_text",
    "generate_weekly_store_health",
    "get_recovery_report",
    "record_post_fix_recovery",
    "record_verdict_and_close",
    "record_verdict_atomic_service",
    "resolve_effective_verdicts",
    "undo_verdict_closure",
]
