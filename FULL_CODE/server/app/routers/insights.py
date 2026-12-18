"""Thin `/v1/insights` router for systemic queue, blind spots, store health, and fix cards."""

from __future__ import annotations

import datetime as dt
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, status
from pydantic import BaseModel, ConfigDict

from app.domain.scope import Scope
from app.routers.schemas import PaginationLimit, PaginationOffset
from app.security.policy import get_session_factory_from_app, require_scope
from app.services.closure_service import ScopeError
from app.services.insights_service import InsightsService

router = APIRouter(prefix="/v1/insights", tags=["insights"])


class SystemicIssueItemSchema(BaseModel):
    """Explicit allow-listed HQ systemic issue item."""

    model_config = ConfigDict(extra="forbid")

    issue_id: str
    issue_date: dt.date
    sku_id: str
    affected_store_ids: list[str]
    affected_store_count: int
    onset_date: dt.date | None
    estimated_lost_units: float
    summary: str


class SystemicQueueResponseSchema(BaseModel):
    """Paginated HQ systemic queue."""

    model_config = ConfigDict(extra="forbid")

    limit: int
    offset: int
    items: list[SystemicIssueItemSchema]


class BlindSpotItemSchema(BaseModel):
    """Explicit allow-listed detectability & cycle-count recommendation item."""

    model_config = ConfigDict(extra="forbid")

    record_id: str
    store_id: str
    sku_id: str
    expected_daily_demand: float
    days_to_detect: int | None
    is_blind_spot: bool
    cycle_count_cadence_days: int | None


class BlindSpotMapResponseSchema(BaseModel):
    """Paginated blind-spot map filtered strictly by caller scope."""

    model_config = ConfigDict(extra="forbid")

    limit: int
    offset: int
    blind_spot_count: int
    total_returned: int
    items: list[BlindSpotItemSchema]


class StoreHealthWeekSchema(BaseModel):
    """Weekly store health estimate with Wilson confidence bounds."""

    model_config = ConfigDict(extra="forbid")

    health_id: str
    week_start: dt.date
    store_id: str
    phantom_rate_estimate: float
    phantom_rate_ci_low: float
    phantom_rate_ci_high: float
    trend_delta: float
    cause_mix: dict[str, float]
    blind_spot_count: int


class StoreHealthResponseSchema(BaseModel):
    """Weekly store health metrics plus explicit estimate digest."""

    model_config = ConfigDict(extra="forbid")

    store_id: str
    limit: int
    offset: int
    digest_lines: list[str]
    weeks: list[StoreHealthWeekSchema]


class FixCardItemSchema(BaseModel):
    """Allow-listed fix card linking confirmed verdict, stock adjustment, and reorder plan."""

    model_config = ConfigDict(extra="forbid")

    verdict_id: str
    verdict_date: dt.date
    store_id: str
    sku_id: str
    is_reverted: bool
    previous_on_hand: float | None
    new_on_hand: float | None
    suggested_reorder_qty: float | None
    lead_time_days: int | None


class FixCardsResponseSchema(BaseModel):
    """Store-scoped fix cards and gated post-fix recovery summary."""

    model_config = ConfigDict(extra="forbid")

    store_id: str
    limit: int
    offset: int
    cards: list[FixCardItemSchema]
    recovery: dict[str, Any]


def _get_service(request: Request) -> InsightsService:
    return InsightsService(get_session_factory_from_app(request))


@router.get("/systemic-queue", response_model=SystemicQueueResponseSchema)
async def get_systemic_queue(
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/insights/systemic-queue"))],
    service: Annotated[InsightsService, Depends(_get_service)],
    issue_date: Annotated[
        dt.date | None,
        Query(alias="date", ge=dt.date(2000, 1, 1), le=dt.date(2100, 1, 1)),
    ] = None,
    limit: PaginationLimit = 50,
    offset: PaginationOffset = 0,
) -> SystemicQueueResponseSchema:
    """Return HQ systemic queue issues for chain-wide planners, analysts, and admins."""
    del scope
    rows = service.list_systemic_queue(issue_date=issue_date, limit=limit, offset=offset)
    return SystemicQueueResponseSchema(
        limit=limit,
        offset=offset,
        items=[
            SystemicIssueItemSchema(
                issue_id=r.issue_id,
                issue_date=r.issue_date,
                sku_id=r.sku_id,
                affected_store_ids=list(r.affected_store_ids),
                affected_store_count=r.affected_store_count,
                onset_date=r.onset_date,
                estimated_lost_units=r.estimated_lost_units,
                summary=r.summary,
            )
            for r in rows
        ],
    )


@router.get("/blind-spots", response_model=BlindSpotMapResponseSchema)
async def get_blind_spots(
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/insights/blind-spots"))],
    service: Annotated[InsightsService, Depends(_get_service)],
    store_id: Annotated[
        str | None,
        Query(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$"),
    ] = None,
    blind_spots_only: bool = False,
    limit: PaginationLimit = 100,
    offset: PaginationOffset = 0,
) -> BlindSpotMapResponseSchema:
    """Return SKU-store detectability and blind-spot coverage filtered by `Scope`."""
    try:
        res = service.list_blind_spots(
            scope,
            store_id=store_id,
            blind_spots_only=blind_spots_only,
            limit=limit,
            offset=offset,
        )
    except ScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return BlindSpotMapResponseSchema(
        limit=limit,
        offset=offset,
        blind_spot_count=res.blind_spot_count,
        total_returned=res.total_returned,
        items=[
            BlindSpotItemSchema(
                record_id=r.record_id,
                store_id=r.store_id,
                sku_id=r.sku_id,
                expected_daily_demand=r.expected_daily_demand,
                days_to_detect=r.days_to_detect,
                is_blind_spot=r.is_blind_spot,
                cycle_count_cadence_days=r.cycle_count_cadence_days,
            )
            for r in res.items
        ],
    )


@router.get("/stores/{store_id}/health", response_model=StoreHealthResponseSchema)
async def get_store_health(
    store_id: Annotated[str, Path(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/insights/stores/{store_id}/health"))],
    service: Annotated[InsightsService, Depends(_get_service)],
    limit: PaginationLimit = 20,
    offset: PaginationOffset = 0,
) -> StoreHealthResponseSchema:
    """Return weekly store health aggregates and estimate digest narrative."""
    try:
        res = service.get_store_health(scope, store_id=store_id, limit=limit, offset=offset)
    except ScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return StoreHealthResponseSchema(
        store_id=res.store_id,
        limit=limit,
        offset=offset,
        digest_lines=list(res.digest_lines),
        weeks=[
            StoreHealthWeekSchema(
                health_id=w.health_id,
                week_start=w.week_start,
                store_id=w.store_id,
                phantom_rate_estimate=w.phantom_rate_estimate,
                phantom_rate_ci_low=w.phantom_rate_ci_low,
                phantom_rate_ci_high=w.phantom_rate_ci_high,
                trend_delta=w.trend_delta,
                cause_mix=dict(w.cause_mix),
                blind_spot_count=w.blind_spot_count,
            )
            for w in res.records
        ],
    )


@router.get("/stores/{store_id}/fix-cards", response_model=FixCardsResponseSchema)
async def get_store_fix_cards(
    store_id: Annotated[str, Path(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    scope: Annotated[
        Scope, Depends(require_scope("GET", "/v1/insights/stores/{store_id}/fix-cards"))
    ],
    service: Annotated[InsightsService, Depends(_get_service)],
    limit: PaginationLimit = 50,
    offset: PaginationOffset = 0,
) -> FixCardsResponseSchema:
    """Return fix closure cards, reorder suggestions, and gated recovery report."""
    try:
        res = service.list_fix_cards(scope, store_id=store_id, limit=limit, offset=offset)
    except ScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return FixCardsResponseSchema(
        store_id=res.store_id,
        limit=limit,
        offset=offset,
        cards=[
            FixCardItemSchema(
                verdict_id=c.verdict.verdict_id,
                verdict_date=c.verdict.verdict_date,
                store_id=c.verdict.store_id,
                sku_id=c.verdict.sku_id,
                is_reverted=c.is_reverted,
                previous_on_hand=(
                    c.stock_adjustment.previous_on_hand if c.stock_adjustment is not None else None
                ),
                new_on_hand=(
                    c.stock_adjustment.new_on_hand if c.stock_adjustment is not None else None
                ),
                suggested_reorder_qty=(
                    c.reorder_suggestion.suggested_qty if c.reorder_suggestion is not None else None
                ),
                lead_time_days=(
                    c.reorder_suggestion.lead_time_days
                    if c.reorder_suggestion is not None
                    else None
                ),
            )
            for c in res.cards
        ],
        recovery=InsightsService.serialize_recovery(res.recovery),
    )
