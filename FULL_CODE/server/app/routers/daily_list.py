"""API router for stores and ranked daily phantom-stockout candidate lists."""

from __future__ import annotations

import datetime as dt
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response, status
from pydantic import BaseModel, ConfigDict

from app.domain.scope import Scope
from app.routers.read_api import get_read_api_config_from_app
from app.security.policy import get_session_factory_from_app, require_scope
from app.services.daily_list_service import (
    CandidateNotFoundError,
    DailyListScopeError,
    DailyListService,
)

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
    objective: str
    available_dates: list[dt.date]
    items: list[DailyCandidateItemSchema]


class CandidateDetailResponseSchema(BaseModel):
    """Explicit allow-listed candidate detail with measured evidence and hypotheses."""

    model_config = ConfigDict(extra="forbid")

    candidate_id: str
    date: dt.date
    store_id: str
    sku_id: str
    score: float
    type: str
    is_hypothesis: bool
    scope_flag: str
    reason: str
    evidence: dict[str, Any]
    onset_earliest: dt.date | None
    onset_most_likely: dt.date | None
    cause_hypotheses: list[dict[str, Any]]
    source: str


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
    objective: Annotated[Literal["benchmark", "business"], Query()] = "benchmark",
    limit: Annotated[int, Query(ge=1, le=20)] = 20,
) -> DailyListResponseSchema:
    """Return up to 20 ranked candidates for `store_id` on `date`."""
    try:
        result = service.get_daily_list(
            scope,
            store_id=store_id,
            target_date=target_date,
            objective=objective,
            limit=limit,
        )
    except DailyListScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return DailyListResponseSchema(
        store_id=result.store_id,
        date=result.target_date,
        objective=objective,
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


@router.get(
    "/stores/{store_id}/candidates/{candidate_id}",
    response_model=CandidateDetailResponseSchema,
)
async def get_candidate_detail(
    store_id: Annotated[str, Path(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    candidate_id: Annotated[str, Path(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    scope: Annotated[
        Scope,
        Depends(require_scope("GET", "/v1/stores/{store_id}/candidates/{candidate_id}")),
    ],
    service: Annotated[DailyListService, Depends(_get_service)],
) -> CandidateDetailResponseSchema:
    """Return detailed evidence, onset window, and cause hypotheses for one candidate."""
    try:
        cand = service.get_candidate_detail(scope, store_id=store_id, candidate_id=candidate_id)
    except DailyListScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except CandidateNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return CandidateDetailResponseSchema(
        candidate_id=cand.candidate_id,
        date=cand.candidate_date,
        store_id=cand.store_id,
        sku_id=cand.sku_id,
        score=cand.score,
        type=str(cand.candidate_type),
        is_hypothesis=bool(cand.evidence.get("is_hypothesis", False)),
        scope_flag=str(cand.scope_flag),
        reason=cand.reason,
        evidence=dict(cand.evidence),
        onset_earliest=cand.onset_earliest,
        onset_most_likely=cand.onset_most_likely,
        cause_hypotheses=[dict(h) for h in cand.cause_hypotheses],
        source=str(cand.source),
    )


@router.get("/stores/{store_id}/daily-list/export.csv")
async def export_daily_list_csv(
    store_id: Annotated[str, Path(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    scope: Annotated[
        Scope,
        Depends(require_scope("GET", "/v1/stores/{store_id}/daily-list/export.csv")),
    ],
    service: Annotated[DailyListService, Depends(_get_service)],
    target_date: Annotated[
        dt.date | None,
        Query(alias="date", ge=dt.date(2000, 1, 1), le=dt.date(2100, 1, 1)),
    ] = None,
    objective: Annotated[Literal["benchmark", "business"], Query()] = "benchmark",
    limit: Annotated[int, Query(ge=1, le=20)] = 20,
) -> Response:
    """Download top-20 list as formula-neutralized CSV within caller scope."""
    try:
        csv_body, resolved_date, _ = service.export_daily_list_csv(
            scope,
            store_id=store_id,
            target_date=target_date,
            objective=objective,
            limit=limit,
        )
    except DailyListScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    suffix = resolved_date.isoformat() if resolved_date is not None else "latest"
    return Response(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="daily_list_{store_id}_{suffix}.csv"'
        },
    )
