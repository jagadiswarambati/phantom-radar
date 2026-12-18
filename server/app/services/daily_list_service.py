"""Service layer for daily ranked candidate lists and store summaries."""

from __future__ import annotations

import csv
import io
from dataclasses import dataclass
from datetime import date
from typing import Literal

from sqlalchemy.orm import Session, sessionmaker

from app.domain.models import Candidate
from app.domain.scope import Scope
from app.repositories.base import EntityMissingError, ScopeError
from app.repositories.read_api import FileReadConfig, FileReadRepository, StoreMasterRow
from app.repositories.sqlite import SQLAlchemyStoreRepository, SQLAlchemySystemMetadataRepository
from app.services.read_api_service import CHAIN_WIDE_ROLES

MAX_DAILY_LIST_ITEMS = 20
CSV_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")
DEFAULT_CHECK_MINUTES = 1.5
ObjectiveKind = Literal["benchmark", "business"]


@dataclass(frozen=True)
class DailyListResult:
    """Service output for a store's daily ranked list."""

    store_id: str
    target_date: date | None
    available_dates: list[date]
    items: list[Candidate]


class DailyListScopeError(ScopeError):
    """Service error raised when caller requests a store outside their `Scope`."""


class CandidateNotFoundError(EntityMissingError):
    """Service error raised when a requested candidate is missing in store scope."""


class DailyListService:
    """Use-case service reading scoped stores and ranked daily candidates."""

    def __init__(
        self,
        session_factory: sessionmaker[Session],
        *,
        read_api_config: FileReadConfig | None = None,
    ) -> None:
        self._repo = SQLAlchemyStoreRepository(session_factory)
        self._meta_repo = SQLAlchemySystemMetadataRepository(session_factory)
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
        objective: ObjectiveKind = "benchmark",
        limit: int = MAX_DAILY_LIST_ITEMS,
    ) -> DailyListResult:
        """Fetch at most 20 ranked candidates for `(store_id, target_date)` within `scope`."""
        if not scope.allows_store(store_id):
            raise DailyListScopeError(f"Caller scope does not grant access to store '{store_id}'.")

        effective_limit = min(MAX_DAILY_LIST_ITEMS, max(1, int(limit)))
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
        margin_by_sku: dict[str, float] = {}
        if objective == "business" and candidates:
            skus = self._meta_repo.list_skus_by_ids([c.sku_id for c in candidates])
            for kid, sku in skus.items():
                if sku.unit_margin is not None and sku.unit_margin > 0.0:
                    margin_by_sku[kid] = float(sku.unit_margin)

        def _sort_key(cand: Candidate) -> tuple[float, float, int, str]:
            exp_lost = float(cand.evidence.get("expected_lost_units", 0.0) or 0.0)
            silent_days = int(cand.evidence.get("days_silent_recorded", 0) or 0)
            if objective == "business":
                margin = margin_by_sku.get(cand.sku_id, 1.0)
                obj_score = float(cand.score) * margin / DEFAULT_CHECK_MINUTES
            else:
                obj_score = float(cand.score)
            return (-obj_score, -exp_lost, -silent_days, cand.sku_id)

        ranked = sorted(candidates, key=_sort_key)[:effective_limit]
        return DailyListResult(
            store_id=store_id,
            target_date=resolved_date,
            available_dates=available_dates[:60],
            items=ranked,
        )

    def get_candidate_detail(
        self,
        scope: Scope,
        *,
        store_id: str,
        candidate_id: str,
    ) -> Candidate:
        """Return candidate detail with evidence & hypotheses within caller `scope`."""
        if not scope.allows_store(store_id):
            raise DailyListScopeError(f"Caller scope does not grant access to store '{store_id}'.")
        cand = self._repo.get_candidate_for_store(
            scope, store_id=store_id, candidate_id=candidate_id
        )
        if cand is None:
            raise CandidateNotFoundError(
                f"Candidate '{candidate_id}' not found for store '{store_id}'."
            )
        return cand

    def export_daily_list_csv(
        self,
        scope: Scope,
        *,
        store_id: str,
        target_date: date | None = None,
        objective: ObjectiveKind = "benchmark",
        limit: int = MAX_DAILY_LIST_ITEMS,
    ) -> tuple[str, date | None, str]:
        """Export up to 20 ranked candidates as formula-safe UTF-8 CSV."""
        result = self.get_daily_list(
            scope,
            store_id=store_id,
            target_date=target_date,
            objective=objective,
            limit=limit,
        )
        buf = io.StringIO()
        writer = csv.writer(buf, lineterminator="\n")
        writer.writerow(["rank", "date", "store_id", "sku_id", "confidence", "type", "reason"])
        date_str = result.target_date.isoformat() if result.target_date is not None else ""
        for idx, item in enumerate(result.items, start=1):
            writer.writerow(
                [
                    idx,
                    date_str,
                    _neutralize_csv_cell(item.store_id),
                    _neutralize_csv_cell(item.sku_id),
                    f"{float(item.score):.4f}",
                    _neutralize_csv_cell(str(item.candidate_type)),
                    _neutralize_csv_cell(item.reason),
                ]
            )
        return buf.getvalue(), result.target_date, objective


def _neutralize_csv_cell(value: str) -> str:
    stripped = value.lstrip(" ")
    if stripped and stripped.startswith(CSV_FORMULA_PREFIXES):
        return "'" + value
    return value
