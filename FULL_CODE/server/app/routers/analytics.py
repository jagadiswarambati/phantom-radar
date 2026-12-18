"""Read-only, store-scoped analytics router (`/v1/analytics/*`)."""

from __future__ import annotations

import datetime as dt
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict

from app.domain.scope import Scope
from app.routers.read_api import get_read_api_config_from_app
from app.security.policy import require_scope
from app.services.analytics_service import (
    AnalyticsBadRequestError,
    AnalyticsMissingDataError,
    AnalyticsScopeError,
    AnalyticsService,
)

router = APIRouter(prefix="/v1/analytics", tags=["analytics"])

OptionalStoreIdQuery = Annotated[
    str | None,
    Query(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$"),
]


class StoreOverviewRowSchema(BaseModel):
    """Per-store analytics overview row."""

    model_config = ConfigDict(extra="forbid")

    store_id: str
    name: str
    store_format: str
    region: str
    city: str | None
    state: str | None
    label_split: str | None
    flagged_total: int
    phantom: int
    misplaced: int
    delisted: int
    blank: int
    mean_confidence: float
    units_sold_total: float
    flags_per_1000_units: float | None
    dev_hit_rate: float | None


class AnalyticsOverviewResponseSchema(BaseModel):
    """Chain or manager-scoped analytics overview response."""

    model_config = ConfigDict(extra="forbid")

    date_from: dt.date
    date_to: dt.date
    available_min_date: dt.date
    available_max_date: dt.date
    stores_with_flags: int
    total_flags: int
    phantom_total: int
    misplaced_total: int
    delisted_total: int
    blank_total: int
    phantom_share: float
    misplaced_share: float
    avg_list_stability: float
    stores: list[StoreOverviewRowSchema]


class StoreDailyPointSchema(BaseModel):
    """One day of sales and flag counts for a store."""

    model_config = ConfigDict(extra="forbid")

    date: dt.date
    units_sold_total: float
    flagged_total: int
    phantom: int
    misplaced: int
    delisted: int
    blank: int
    list_stability: float | None


class CategoryFlagSchema(BaseModel):
    """Flagged counts by SKU category."""

    model_config = ConfigDict(extra="forbid")

    category: str
    flagged_total: int
    phantom: int
    misplaced: int
    delisted: int


class PersistentSkuSchema(BaseModel):
    """SKU flagged across multiple days in the window."""

    model_config = ConfigDict(extra="forbid")

    sku_id: str
    sku_name: str
    category: str | None
    days_listed: int
    mean_confidence: float
    latest_type: str


class StoreAnalyticsResponseSchema(BaseModel):
    """Detailed store analytics response."""

    model_config = ConfigDict(extra="forbid")

    store_id: str
    name: str
    store_format: str
    region: str
    city: str | None
    state: str | None
    label_split: str | None
    date_from: dt.date
    date_to: dt.date
    available_min_date: dt.date
    available_max_date: dt.date
    list_stability: float
    dev_hit_rate: float | None
    daily: list[StoreDailyPointSchema]
    top_categories: list[CategoryFlagSchema]
    persistent_skus: list[PersistentSkuSchema]


class ChainMultiStoreSkuSchema(BaseModel):
    """Multi-store SKU candidate suspect on a single date."""

    model_config = ConfigDict(extra="forbid")

    sku_id: str
    sku_name: str
    category: str | None
    store_count: int
    store_ids: list[str]
    mean_confidence: float
    hypothesis_label: str


class GroupTotalsSchema(BaseModel):
    """Totals aggregated by store format or region."""

    model_config = ConfigDict(extra="forbid")

    group_name: str
    store_count: int
    flagged_total: int
    phantom: int
    misplaced: int
    delisted: int
    units_sold_total: float


class ChainAnalyticsResponseSchema(BaseModel):
    """Chain-level suspects and rollups on one date."""

    model_config = ConfigDict(extra="forbid")

    date: dt.date
    available_min_date: dt.date
    available_max_date: dt.date
    multi_store_skus: list[ChainMultiStoreSkuSchema]
    by_format: list[GroupTotalsSchema]
    by_region: list[GroupTotalsSchema]


def _get_service(request: Request) -> AnalyticsService:
    return AnalyticsService(get_read_api_config_from_app(request))


@router.get("/overview", response_model=AnalyticsOverviewResponseSchema)
async def get_analytics_overview(
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/analytics/overview"))],
    service: Annotated[AnalyticsService, Depends(_get_service)],
    date_from: Annotated[
        dt.date | None,
        Query(ge=dt.date(2000, 1, 1), le=dt.date(2100, 1, 1)),
    ] = None,
    date_to: Annotated[
        dt.date | None,
        Query(ge=dt.date(2000, 1, 1), le=dt.date(2100, 1, 1)),
    ] = None,
) -> AnalyticsOverviewResponseSchema:
    """Return store-by-store summary & headline metrics over `[date_from, date_to]`."""
    try:
        res = service.get_overview(scope, date_from=date_from, date_to=date_to)
    except AnalyticsMissingDataError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AnalyticsBadRequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc

    return AnalyticsOverviewResponseSchema(
        date_from=res.date_from,
        date_to=res.date_to,
        available_min_date=res.available_min_date,
        available_max_date=res.available_max_date,
        stores_with_flags=res.stores_with_flags,
        total_flags=res.total_flags,
        phantom_total=res.phantom_total,
        misplaced_total=res.misplaced_total,
        delisted_total=res.delisted_total,
        blank_total=res.blank_total,
        phantom_share=res.phantom_share,
        misplaced_share=res.misplaced_share,
        avg_list_stability=res.avg_list_stability,
        stores=[
            StoreOverviewRowSchema(
                store_id=s.store_id,
                name=s.name,
                store_format=s.store_format,
                region=s.region,
                city=s.city,
                state=s.state,
                label_split=s.label_split,
                flagged_total=s.flagged_total,
                phantom=s.phantom,
                misplaced=s.misplaced,
                delisted=s.delisted,
                blank=s.blank,
                mean_confidence=s.mean_confidence,
                units_sold_total=s.units_sold_total,
                flags_per_1000_units=s.flags_per_1000_units,
                dev_hit_rate=s.dev_hit_rate,
            )
            for s in res.stores
        ],
    )


@router.get("/store", response_model=StoreAnalyticsResponseSchema)
async def get_analytics_store(
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/analytics/store"))],
    service: Annotated[AnalyticsService, Depends(_get_service)],
    store_id: OptionalStoreIdQuery = None,
    date_from: Annotated[
        dt.date | None,
        Query(ge=dt.date(2000, 1, 1), le=dt.date(2100, 1, 1)),
    ] = None,
    date_to: Annotated[
        dt.date | None,
        Query(ge=dt.date(2000, 1, 1), le=dt.date(2100, 1, 1)),
    ] = None,
) -> StoreAnalyticsResponseSchema:
    """Return detailed daily series, top categories, persistent SKUs, and list stability."""
    if store_id is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Query parameter `store_id` is required.",
        )
    try:
        res = service.get_store_analytics(
            scope, store_id=store_id, date_from=date_from, date_to=date_to
        )
    except AnalyticsScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except AnalyticsMissingDataError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AnalyticsBadRequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc

    return StoreAnalyticsResponseSchema(
        store_id=res.store_id,
        name=res.name,
        store_format=res.store_format,
        region=res.region,
        city=res.city,
        state=res.state,
        label_split=res.label_split,
        date_from=res.date_from,
        date_to=res.date_to,
        available_min_date=res.available_min_date,
        available_max_date=res.available_max_date,
        list_stability=res.list_stability,
        dev_hit_rate=res.dev_hit_rate,
        daily=[
            StoreDailyPointSchema(
                date=pt.obs_date,
                units_sold_total=pt.units_sold_total,
                flagged_total=pt.flagged_total,
                phantom=pt.phantom,
                misplaced=pt.misplaced,
                delisted=pt.delisted,
                blank=pt.blank,
                list_stability=pt.list_stability,
            )
            for pt in res.daily
        ],
        top_categories=[
            CategoryFlagSchema(
                category=c.category,
                flagged_total=c.flagged_total,
                phantom=c.phantom,
                misplaced=c.misplaced,
                delisted=c.delisted,
            )
            for c in res.top_categories
        ],
        persistent_skus=[
            PersistentSkuSchema(
                sku_id=k.sku_id,
                sku_name=k.sku_name,
                category=k.category,
                days_listed=k.days_listed,
                mean_confidence=k.mean_confidence,
                latest_type=k.latest_type,
            )
            for k in res.persistent_skus
        ],
    )


@router.get("/chain", response_model=ChainAnalyticsResponseSchema)
async def get_analytics_chain(
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/analytics/chain"))],
    service: Annotated[AnalyticsService, Depends(_get_service)],
    target_date: Annotated[
        dt.date | None,
        Query(alias="date", ge=dt.date(2000, 1, 1), le=dt.date(2100, 1, 1)),
    ] = None,
) -> ChainAnalyticsResponseSchema:
    """Return SKUs flagged across multiple stores on `date` plus format/region breakdowns."""
    try:
        res = service.get_chain_analytics(scope, target_date=target_date)
    except AnalyticsMissingDataError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AnalyticsBadRequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc

    return ChainAnalyticsResponseSchema(
        date=res.target_date,
        available_min_date=res.available_min_date,
        available_max_date=res.available_max_date,
        multi_store_skus=[
            ChainMultiStoreSkuSchema(
                sku_id=m.sku_id,
                sku_name=m.sku_name,
                category=m.category,
                store_count=m.store_count,
                store_ids=list(m.store_ids),
                mean_confidence=m.mean_confidence,
                hypothesis_label=m.hypothesis_label,
            )
            for m in res.multi_store_skus
        ],
        by_format=[
            GroupTotalsSchema(
                group_name=g.group_name,
                store_count=g.store_count,
                flagged_total=g.flagged_total,
                phantom=g.phantom,
                misplaced=g.misplaced,
                delisted=g.delisted,
                units_sold_total=g.units_sold_total,
            )
            for g in res.by_format
        ],
        by_region=[
            GroupTotalsSchema(
                group_name=g.group_name,
                store_count=g.store_count,
                flagged_total=g.flagged_total,
                phantom=g.phantom,
                misplaced=g.misplaced,
                delisted=g.delisted,
                units_sold_total=g.units_sold_total,
            )
            for g in res.by_region
        ],
    )
