"""Service orchestration for HQ systemic queue, blind-spot map, store health, and fix cards."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy.orm import Session, sessionmaker

from app.domain.models import (
    DetectabilityRecord,
    ReorderSuggestion,
    StockAdjustment,
    StoreHealthWeekly,
    SystemicIssue,
    Verdict,
    VerdictReasonCode,
)
from app.domain.scope import Scope
from app.repositories.base import ScopeError
from app.repositories.sqlite import (
    SQLAlchemyAuditRepository,
    SQLAlchemyStoreRepository,
    SQLAlchemySystemMetadataRepository,
)
from app.services.closure_service import ExposedRecoveryReport, get_recovery_report


@dataclass(frozen=True)
class BlindSpotResult:
    """Scoped blind-spot detectability records paired with aggregate counts."""

    items: tuple[DetectabilityRecord, ...]
    blind_spot_count: int
    total_returned: int


@dataclass(frozen=True)
class StoreHealthResponseData:
    """Scoped weekly store-health metrics and explicit estimate digest narrative."""

    store_id: str
    records: tuple[StoreHealthWeekly, ...]
    digest_lines: tuple[str, ...]


@dataclass(frozen=True)
class FixCardItem:
    """Single fix card combining verdict, stock adjustment, and reorder suggestion."""

    verdict: Verdict
    stock_adjustment: StockAdjustment | None
    reorder_suggestion: ReorderSuggestion | None
    is_reverted: bool


@dataclass(frozen=True)
class FixCardsResponseData:
    """Store-scoped fix cards plus gated post-fix recovery summary."""

    store_id: str
    cards: tuple[FixCardItem, ...]
    recovery: ExposedRecoveryReport


class InsightsService:
    """Coordinates P1-P5 analytical insight reads under strict `Scope` enforcement."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._store_repo = SQLAlchemyStoreRepository(session_factory)
        self._meta_repo = SQLAlchemySystemMetadataRepository(session_factory)
        self._audit_repo = SQLAlchemyAuditRepository(session_factory)

    def list_systemic_queue(
        self,
        *,
        issue_date: date | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[SystemicIssue]:
        """Return paginated chain-wide HQ systemic issues."""
        return self._meta_repo.list_systemic_issues(
            issue_date=issue_date,
            limit=limit,
            offset=offset,
        )

    def list_blind_spots(
        self,
        scope: Scope,
        *,
        store_id: str | None = None,
        blind_spots_only: bool = False,
        limit: int = 100,
        offset: int = 0,
    ) -> BlindSpotResult:
        """Return detectability and blind-spot coverage within caller `Scope`."""
        if store_id is not None and not scope.allows_store(store_id):
            raise ScopeError(f"Caller scope does not grant access to store '{store_id}'.")
        rows = self._store_repo.list_detectability(
            scope,
            store_id=store_id,
            blind_spots_only=blind_spots_only,
            limit=limit,
            offset=offset,
        )
        blind_count = sum(1 for r in rows if r.is_blind_spot)
        return BlindSpotResult(
            items=tuple(rows),
            blind_spot_count=blind_count,
            total_returned=len(rows),
        )

    def get_store_health(
        self,
        scope: Scope,
        *,
        store_id: str,
        limit: int = 20,
        offset: int = 0,
    ) -> StoreHealthResponseData:
        """Return weekly store health summaries and estimate digest text within `Scope`."""
        if not scope.allows_store(store_id):
            raise ScopeError(f"Caller scope does not grant access to store '{store_id}'.")
        all_rows = self._store_repo.list_store_health_weekly(scope, store_id=store_id)
        sliced = all_rows[offset : offset + limit]
        digest_lines = tuple(
            f"[ESTIMATE] {r.store_id} week {r.week_start.isoformat()}: "
            f"phantom_rate={r.phantom_rate_estimate:.1%} "
            f"[{r.phantom_rate_ci_low:.1%}, {r.phantom_rate_ci_high:.1%}], "
            f"delta={r.trend_delta:+.1%}, blind_spots={r.blind_spot_count}"
            for r in sliced
        )
        return StoreHealthResponseData(
            store_id=store_id,
            records=tuple(sliced),
            digest_lines=digest_lines,
        )

    def list_fix_cards(
        self,
        scope: Scope,
        *,
        store_id: str,
        limit: int = 50,
        offset: int = 0,
    ) -> FixCardsResponseData:
        """Return confirmed fix cards with adjustments, reorder quantities, and recovery status."""
        if not scope.allows_store(store_id):
            raise ScopeError(f"Caller scope does not grant access to store '{store_id}'.")
        verdicts = self._store_repo.list_verdicts(
            scope, store_id=store_id, limit=limit, offset=offset
        )
        adjustments = {
            a.verdict_id: a
            for a in self._store_repo.list_stock_adjustments(scope, store_id=store_id, limit=500)
        }
        reorders = {
            r.verdict_id: r
            for r in self._store_repo.list_reorder_suggestions(scope, store_id=store_id, limit=500)
        }
        reverted_ids = {
            str(e.target_id)
            for e in self._audit_repo.list_entries(limit=100_000)
            if e.action == "closure.undone" and e.target_type == "verdict"
        }

        cards: list[FixCardItem] = []
        for v in verdicts:
            if v.reason_code != VerdictReasonCode.FOUND_PHANTOM:
                continue
            cards.append(
                FixCardItem(
                    verdict=v,
                    stock_adjustment=adjustments.get(v.verdict_id),
                    reorder_suggestion=reorders.get(v.verdict_id),
                    is_reverted=(v.verdict_id in reverted_ids),
                )
            )
        recovery = get_recovery_report(
            scope=scope,
            store_repo=self._store_repo,
            audit_repo=self._audit_repo,
            store_id=store_id,
        )
        return FixCardsResponseData(
            store_id=store_id,
            cards=tuple(cards),
            recovery=recovery,
        )

    @staticmethod
    def serialize_recovery(report: ExposedRecoveryReport) -> dict[str, Any]:
        """Convert gated `ExposedRecoveryReport` into allow-listed plain values."""
        s = report.summary
        return {
            "confirmed_fix_count": s.confirmed_fix_count,
            "min_required_fixes": s.min_required_fixes,
            "is_gated": s.is_gated,
            "mean_recovery_ratio": None if s.is_gated else s.mean_recovery_ratio,
            "ci_low": None if s.is_gated else s.ci_low,
            "ci_high": None if s.is_gated else s.ci_high,
            "statement": s.statement,
            "is_estimate": s.is_estimate,
            "timestamp_utc": datetime.now(UTC).isoformat(),
        }
