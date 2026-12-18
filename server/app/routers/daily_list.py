"""API router for stores and ranked daily phantom-stockout candidate lists."""

from __future__ import annotations

import datetime as dt
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Path, Query, Request
from pydantic import BaseModel, ConfigDict

from app.domain.scope import Scope
from app.routers.read_api import get_read_api_config_from_app
from app.security.policy import get_session_factory_from_app, require_scope
from app.services.daily_list_service import DailyListService

router = APIRouter(prefix="/v1", tags=["daily-list"])


class StoreSummarySchema(BaseModel):
    """Explicit allow-list response schema for a store."""

    model_config = ConfigDict(extra="forbid")

    store_id: str
    name: str
    store_format: str
    region: str
    city: str | None = None
    state: str | None = None
    label_split: str | None = None
    source: str


class StoresResponseSchema(BaseModel):
    """List of stores accessible within caller scope."""

    model_config = ConfigDict(extra="forbid")

    stores: list[StoreSummarySchema]


class DailyCandidateItemSchema(BaseModel):
    """Explicit allow-list response schema for one ranked candidate row."""

    model_config = ConfigDict(extra="forbid")

    rank: int
    sku_id: str
    confidence: float
    type: str
    is_hypothesis: bool
    reason: str
    evidence: dict[str, Any]
    source: str


class DailyListResponseSchema(BaseModel):
    """Ranked daily list response (at most 20 rows)."""

    model_config = ConfigDict(extra="forbid")

    store_id: str
    date: dt.date | None
    available_dates: list[dt.date]
    items: list[DailyCandidateItemSchema]


def _get_service(request: Request) -> DailyListService:
    return DailyListService(
        get_session_factory_from_app(request),
        read_api_config=get_read_api_config_from_app(request),
    )


@router.get("/stores", response_model=StoresResponseSchema)
async def list_stores(
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/stores"))],
    service: Annotated[DailyListService, Depends(_get_service)],
) -> StoresResponseSchema:
    """List stores visible to the authenticated user's database-derived scope."""
    stores = service.list_stores(scope)
    return StoresResponseSchema(
        stores=[
            StoreSummarySchema(
                store_id=s.store_id,
                name=s.name,
                store_format=s.store_format,
                region=s.region,
                city=s.city,
                state=s.state,
                label_split=s.label_split,
                source=s.source,
            )
            for s in stores
        ]
    )


@router.get("/stores/{store_id}/daily-list", response_model=DailyListResponseSchema)
async def get_daily_list(
    store_id: Annotated[
        str,
        Path(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$"),
    ],
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/stores/{store_id}/daily-list"))],
    service: Annotated[DailyListService, Depends(_get_service)],
    target_date: Annotated[
        dt.date | None,
        Query(alias="date", ge=dt.date(2000, 1, 1), le=dt.date(2100, 1, 1)),
    ] = None,
) -> DailyListResponseSchema:
    """Return up to 20 ranked candidates for `store_id` on `date`."""
    result = service.get_daily_list(scope, store_id=store_id, target_date=target_date)
    return DailyListResponseSchema(
        store_id=result.store_id,
        date=result.target_date,
        available_dates=result.available_dates,
        items=[
            DailyCandidateItemSchema(
                rank=idx,
                sku_id=item.sku_id,
                confidence=item.score,
                type=str(item.candidate_type),
                is_hypothesis=bool(item.evidence.get("is_hypothesis", False)),
                reason=item.reason,
                evidence=dict(item.evidence),
                source=str(item.source),
            )
            for idx, item in enumerate(result.items, start=1)
        ],
    )
