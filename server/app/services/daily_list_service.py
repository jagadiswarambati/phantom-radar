"""Service layer for daily ranked candidate lists and store summaries."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from sqlalchemy.orm import Session, sessionmaker

from app.domain.models import Candidate
from app.domain.scope import Scope
from app.repositories.read_api import FileReadConfig, FileReadRepository, StoreMasterRow
from app.repositories.sqlite import SQLAlchemyStoreRepository
from app.services.read_api_service import CHAIN_WIDE_ROLES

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

    def __init__(
        self,
        session_factory: sessionmaker[Session],
        *,
        read_api_config: FileReadConfig | None = None,
    ) -> None:
        self._repo = SQLAlchemyStoreRepository(session_factory)
        self._file_repo = (
            FileReadRepository(read_api_config) if read_api_config is not None else None
        )

    def list_stores(self, scope: Scope) -> list[StoreMasterRow]:
        """List stores permitted by `scope`, preferring real `store_master` rows when seeded."""
        meta_by_id: dict[str, StoreMasterRow] = {}
        if self._file_repo is not None:
            meta_by_id = {s.store_id: s for s in self._file_repo.load_all_stores()}

        eff_scope = scope
        db_stores = self._repo.list_stores(scope)
        has_real_master = any(m.source == "real" for m in meta_by_id.values())
        if scope.role in CHAIN_WIDE_ROLES and self._file_repo is not None:
            if not db_stores:
                all_ids = frozenset(meta_by_id.keys()).union(scope.allowed_store_ids)
                eff_scope = Scope(user_id=scope.user_id, role=scope.role, allowed_store_ids=all_ids)
                db_stores = self._repo.list_stores(eff_scope)
            elif has_real_master:
                # Expand chain-wide roles across real master stores when real stores are in DB.
                all_real_scope = Scope(
                    user_id=scope.user_id,
                    role=scope.role,
                    allowed_store_ids=frozenset(meta_by_id.keys()),
                )
                real_in_db = self._repo.list_stores(all_real_scope)
                if real_in_db:
                    eff_scope = Scope(
                        user_id=scope.user_id,
                        role=scope.role,
                        allowed_store_ids=scope.allowed_store_ids.union(meta_by_id.keys()),
                    )
                    db_stores = self._repo.list_stores(eff_scope)

        if db_stores:
            enriched = [
                StoreMasterRow(
                    store_id=s.store_id,
                    name=s.name,
                    store_format=s.store_format,
                    region=s.region,
                    city=meta_by_id[s.store_id].city if s.store_id in meta_by_id else None,
                    state=meta_by_id[s.store_id].state if s.store_id in meta_by_id else None,
                    label_split=s.label_split
                    or (meta_by_id[s.store_id].label_split if s.store_id in meta_by_id else None),
                    source=str(s.source),
                )
                for s in db_stores
            ]
            # Sort real/master stores first so `/app` selects a store with predictions by default.
            enriched.sort(key=lambda r: (0 if r.store_id in meta_by_id else 1, r.store_id))
            return enriched

        if self._file_repo is not None:
            return self._file_repo.list_stores(eff_scope)
        return []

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
