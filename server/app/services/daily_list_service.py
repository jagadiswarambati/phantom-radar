"""Service layer for daily ranked candidate lists and store summaries."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from sqlalchemy.orm import Session, sessionmaker

from app.domain.models import Candidate, Store
from app.domain.scope import Scope
from app.repositories.sqlite import SQLAlchemyStoreRepository

MAX_DAILY_LIST_ITEMS = 20


@dataclass(frozen=True)
class DailyListResult:
    """Service output for a store's daily ranked list."""

    store_id: str
    target_date: date | None
    available_dates: list[date]
    items: list[Candidate]


class DailyListService:
    """Use-case service reading scoped stores and ranked daily candidates."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._repo = SQLAlchemyStoreRepository(session_factory)

    def list_stores(self, scope: Scope) -> list[Store]:
        """List stores permitted by `scope`."""
        return self._repo.list_stores(scope)

    def get_daily_list(
        self,
        scope: Scope,
        *,
        store_id: str,
        target_date: date | None = None,
    ) -> DailyListResult:
        """Fetch at most 20 ranked candidates for `(store_id, target_date)` within `scope`."""
        available_dates = self._repo.list_candidate_dates(scope, store_id=store_id)
        resolved_date = target_date
        if resolved_date is None and available_dates:
            resolved_date = available_dates[0]

        if resolved_date is None:
            return DailyListResult(
                store_id=store_id,
                target_date=None,
                available_dates=[],
                items=[],
            )

        candidates = self._repo.list_candidates(
            scope,
            candidate_date=resolved_date,
            store_id=store_id,
        )
        ranked = sorted(candidates, key=lambda c: (-c.score, c.sku_id))[:MAX_DAILY_LIST_ITEMS]
        return DailyListResult(
            store_id=store_id,
            target_date=resolved_date,
            available_dates=available_dates[:60],
            items=ranked,
        )
