"""Service layer enforcing role-scoped store visibility for analytics views."""

from __future__ import annotations

from datetime import date

from app.domain.scope import Role, Scope
from app.repositories.analytics_repository import (
    AnalyticsOverviewResult,
    AnalyticsRepository,
    AnalyticsValidationError,
    ChainAnalyticsResult,
    StoreAnalyticsResult,
)
from app.repositories.base import ScopeError
from app.repositories.read_api import FileReadConfig, FileReadRepository, MissingArtifactError

ANALYTICS_CHAIN_ROLES: frozenset[Role] = frozenset(
    {Role.ADMIN, Role.REGIONAL_ANALYST, Role.HQ_PLANNER}
)


class AnalyticsScopeError(PermissionError):
    """Raised when an analytics query targets a store outside caller scope."""


class AnalyticsBadRequestError(ValueError):
    """Raised when analytics parameters fail validation against available data."""


class AnalyticsMissingDataError(FileNotFoundError):
    """Raised when required predictions or observation datasets are absent."""


class AnalyticsService:
    """Coordinates store-scoped analytics queries without exposing repository internals."""

    def __init__(self, config: FileReadConfig) -> None:
        self._file_repo = FileReadRepository(config)
        self._repo = AnalyticsRepository(config)

    def effective_scope(self, caller_scope: Scope) -> Scope:
        """Expand scope to all stores for chain roles; preserve strict store list for managers."""
        if caller_scope.role in ANALYTICS_CHAIN_ROLES:
            all_ids = frozenset(s.store_id for s in self._file_repo.load_all_stores())
            return Scope(
                user_id=caller_scope.user_id,
                role=caller_scope.role,
                allowed_store_ids=caller_scope.allowed_store_ids.union(all_ids),
            )
        return caller_scope

    def get_overview(
        self,
        caller_scope: Scope,
        *,
        date_from: date | None = None,
        date_to: date | None = None,
    ) -> AnalyticsOverviewResult:
        """Return aggregated store metrics and headline KPIs."""
        eff = self.effective_scope(caller_scope)
        try:
            return self._repo.get_overview(eff, date_from=date_from, date_to=date_to)
        except MissingArtifactError as exc:
            raise AnalyticsMissingDataError(str(exc)) from exc
        except AnalyticsValidationError as exc:
            raise AnalyticsBadRequestError(str(exc)) from exc

    def get_store_analytics(
        self,
        caller_scope: Scope,
        *,
        store_id: str,
        date_from: date | None = None,
        date_to: date | None = None,
    ) -> StoreAnalyticsResult:
        """Return store-level daily trend, categories, persistent SKUs, and list stability."""
        eff = self.effective_scope(caller_scope)
        try:
            return self._repo.get_store_analytics(
                eff, store_id=store_id, date_from=date_from, date_to=date_to
            )
        except ScopeError as exc:
            raise AnalyticsScopeError(str(exc)) from exc
        except MissingArtifactError as exc:
            raise AnalyticsMissingDataError(str(exc)) from exc
        except AnalyticsValidationError as exc:
            raise AnalyticsBadRequestError(str(exc)) from exc

    def get_chain_analytics(
        self,
        caller_scope: Scope,
        *,
        target_date: date | None = None,
    ) -> ChainAnalyticsResult:
        """Return multi-store SKU suspects and format/region rollups within caller scope."""
        eff = self.effective_scope(caller_scope)
        try:
            return self._repo.get_chain_analytics(eff, target_date=target_date)
        except MissingArtifactError as exc:
            raise AnalyticsMissingDataError(str(exc)) from exc
        except AnalyticsValidationError as exc:
            raise AnalyticsBadRequestError(str(exc)) from exc
