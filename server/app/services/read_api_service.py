"""Application service orchestrating read-only store, list, series, and evidence views."""

from __future__ import annotations

from datetime import date

from app.domain.scope import Role, Scope
from app.repositories.base import ScopeError
from app.repositories.read_api import (
    EvidenceResult,
    FileReadConfig,
    FileReadRepository,
    MissingArtifactError,
    ReadListResult,
    SkuSeriesResult,
    StoreMasterRow,
)

CHAIN_WIDE_ROLES: frozenset[Role] = frozenset({Role.ADMIN, Role.REGIONAL_ANALYST, Role.HQ_PLANNER})


class StoreScopeDeniedError(PermissionError):
    """Service error raised when a caller requests a store outside their `Scope`."""


class ReadArtifactMissingError(FileNotFoundError):
    """Service error raised when prediction, dataset, or evidence files are missing."""


ReadConfig = FileReadConfig


class ReadApiService:
    """Enforces role-based store expansion and delegates to `FileReadRepository`."""

    def __init__(self, config: FileReadConfig) -> None:
        self._repo = FileReadRepository(config)

    def effective_scope(self, caller_scope: Scope) -> Scope:
        """Expand scope to all stores for chain roles; keep manager scope strict."""
        if caller_scope.role in CHAIN_WIDE_ROLES:
            all_ids = frozenset(s.store_id for s in self._repo.load_all_stores())
            merged = caller_scope.allowed_store_ids.union(all_ids)
            return Scope(
                user_id=caller_scope.user_id,
                role=caller_scope.role,
                allowed_store_ids=merged,
            )
        return caller_scope

    def list_stores(self, caller_scope: Scope) -> list[StoreMasterRow]:
        """Return store metadata permitted for the caller."""
        eff = self.effective_scope(caller_scope)
        return self._repo.list_stores(eff)

    def list_dates(self, caller_scope: Scope, *, store_id: str) -> list[date]:
        """Return sorted dates having ranked lists for `store_id`."""
        eff = self.effective_scope(caller_scope)
        try:
            return self._repo.list_dates(eff, store_id=store_id)
        except ScopeError as exc:
            raise StoreScopeDeniedError(str(exc)) from exc
        except MissingArtifactError as exc:
            raise ReadArtifactMissingError(str(exc)) from exc

    def get_daily_list(
        self,
        caller_scope: Scope,
        *,
        store_id: str,
        target_date: date,
    ) -> ReadListResult:
        """Return up to 20 ranked candidates for `(store_id, target_date)`."""
        eff = self.effective_scope(caller_scope)
        try:
            return self._repo.get_daily_list(eff, store_id=store_id, target_date=target_date)
        except ScopeError as exc:
            raise StoreScopeDeniedError(str(exc)) from exc
        except MissingArtifactError as exc:
            raise ReadArtifactMissingError(str(exc)) from exc

    def get_sku_series(
        self,
        caller_scope: Scope,
        *,
        store_id: str,
        sku_id: str,
        end_date: date,
        days: int = 60,
    ) -> SkuSeriesResult:
        """Return causal daily sales/stock series up to `end_date` for `(store_id, sku_id)`."""
        eff = self.effective_scope(caller_scope)
        try:
            return self._repo.get_sku_series(
                eff, store_id=store_id, sku_id=sku_id, end_date=end_date, days=days
            )
        except ScopeError as exc:
            raise StoreScopeDeniedError(str(exc)) from exc
        except MissingArtifactError as exc:
            raise ReadArtifactMissingError(str(exc)) from exc

    def get_evidence(self) -> EvidenceResult:
        """Return dev evaluation score metadata if available."""
        try:
            return self._repo.get_evidence()
        except MissingArtifactError as exc:
            raise ReadArtifactMissingError(str(exc)) from exc
