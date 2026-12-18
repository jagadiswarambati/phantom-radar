"""Store-scoped manager verification verdicts, atomic phantom closure, and undo."""

from __future__ import annotations

import datetime as dt
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, status
from pydantic import BaseModel, ConfigDict, Field

from app.domain.models import VerdictReasonCode
from app.domain.scope import Scope
from app.routers.schemas import PaginationLimit, PaginationOffset, SafeIdStr
from app.security.policy import get_session_factory_from_app, require_scope
from app.services.closure_service import (
    ClosureService,
    EntityMissingError,
    IdempotencyConflictError,
    ScopeError,
    UndoWindowExpiredError,
)

router = APIRouter(prefix="/v1/stores/{store_id}/verdicts", tags=["verdicts"])


class VerdictCreateRequestSchema(BaseModel):
    """Strict payload for recording a physical shelf verification verdict."""

    model_config = ConfigDict(extra="forbid")

    sku_id: SafeIdStr
    verdict_date: dt.date = Field(ge=dt.date(2000, 1, 1), le=dt.date(2100, 1, 1))
    reason_code: VerdictReasonCode
    idempotency_key: str = Field(min_length=4, max_length=128, pattern=r"^[A-Za-z0-9_.:-]+$")
    previous_on_hand: float = Field(default=0.0, ge=0.0, le=1_000_000.0)
    new_on_hand: float | None = Field(default=None, ge=0.0, le=1_000_000.0)
    expected_daily_demand: float | None = Field(default=None, ge=0.0, le=100_000.0)
    lead_time_days: int | None = Field(default=None, ge=1, le=90)
    notes: str | None = Field(default=None, max_length=500)


class StockAdjustmentSummarySchema(BaseModel):
    """Explicit allow-listed stock adjustment record."""

    model_config = ConfigDict(extra="forbid")

    adjustment_id: str
    verdict_id: str
    adjustment_date: dt.date
    store_id: str
    sku_id: str
    previous_on_hand: float
    new_on_hand: float
    is_reverted: bool


class ReorderSuggestionSummarySchema(BaseModel):
    """Explicit allow-listed replenishment suggestion record."""

    model_config = ConfigDict(extra="forbid")

    suggestion_id: str
    verdict_id: str
    suggestion_date: dt.date
    store_id: str
    sku_id: str
    expected_daily_demand: float
    lead_time_days: int
    suggested_qty: float


class VerdictItemSchema(BaseModel):
    """Allow-listed verdict item."""

    model_config = ConfigDict(extra="forbid")

    verdict_id: str
    verdict_date: dt.date
    store_id: str
    sku_id: str
    user_id: str
    reason_code: str
    idempotency_key: str
    notes: str | None
    created_at: dt.datetime


class VerdictListResponseSchema(BaseModel):
    """Paginated verdicts for one store."""

    model_config = ConfigDict(extra="forbid")

    store_id: str
    limit: int
    offset: int
    items: list[VerdictItemSchema]


class VerdictCreateResponseSchema(BaseModel):
    """Result of recording a verdict + atomic phantom closure artifacts."""

    model_config = ConfigDict(extra="forbid")

    verdict_id: str
    verdict_date: dt.date
    store_id: str
    sku_id: str
    reason_code: str
    idempotency_key: str
    notes: str | None
    idempotent_replay: bool
    state_reset_queued: bool
    effective_verdict_id: str | None = None
    superseded_by_conflict: bool = False
    stock_adjustment: StockAdjustmentSummarySchema | None
    reorder_suggestion: ReorderSuggestionSummarySchema | None
    created_at: dt.datetime


class VerdictUndoResponseSchema(BaseModel):
    """Outcome of reversing a confirmed phantom closure within the undo window."""

    model_config = ConfigDict(extra="forbid")

    verdict_id: str
    reverted_adjustment: StockAdjustmentSummarySchema | None
    filter_state_restored: bool


def _get_service(request: Request) -> ClosureService:
    return ClosureService(get_session_factory_from_app(request))


@router.get("", response_model=VerdictListResponseSchema)
async def list_store_verdicts(
    store_id: Annotated[str, Path(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/stores/{store_id}/verdicts"))],
    service: Annotated[ClosureService, Depends(_get_service)],
    sku_id: Annotated[
        str | None,
        Query(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$"),
    ] = None,
    limit: PaginationLimit = 50,
    offset: PaginationOffset = 0,
) -> VerdictListResponseSchema:
    """List verdicts recorded for `store_id` within caller scope."""
    try:
        rows = service.list_verdicts(
            scope,
            store_id=store_id,
            sku_id=sku_id,
            limit=limit,
            offset=offset,
        )
    except ScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return VerdictListResponseSchema(
        store_id=store_id,
        limit=limit,
        offset=offset,
        items=[
            VerdictItemSchema(
                verdict_id=v.verdict_id,
                verdict_date=v.verdict_date,
                store_id=v.store_id,
                sku_id=v.sku_id,
                user_id=v.user_id,
                reason_code=str(v.reason_code),
                idempotency_key=v.idempotency_key,
                notes=v.notes,
                created_at=v.created_at,
            )
            for v in rows
        ],
    )


@router.post("", response_model=VerdictCreateResponseSchema, status_code=status.HTTP_201_CREATED)
async def create_store_verdict(
    store_id: Annotated[str, Path(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    payload: VerdictCreateRequestSchema,
    scope: Annotated[Scope, Depends(require_scope("POST", "/v1/stores/{store_id}/verdicts"))],
    service: Annotated[ClosureService, Depends(_get_service)],
) -> VerdictCreateResponseSchema:
    """Record a verdict; on `found_phantom`, atomically adjust stock and queue a filter reset."""
    try:
        out = service.record_verdict(
            scope=scope,
            store_id=store_id,
            sku_id=payload.sku_id,
            verdict_date=payload.verdict_date,
            reason_code=payload.reason_code,
            idempotency_key=payload.idempotency_key,
            previous_on_hand=payload.previous_on_hand,
            new_on_hand=payload.new_on_hand,
            expected_daily_demand=payload.expected_daily_demand,
            lead_time_days=payload.lead_time_days,
            notes=payload.notes,
        )
    except ScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except IdempotencyConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except EntityMissingError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    adj = out.stock_adjustment
    reord = out.reorder_suggestion
    reset_queued = bool(
        out.filter_state is not None and out.filter_state.state_payload.get("reset_queued", False)
    )
    return VerdictCreateResponseSchema(
        verdict_id=out.verdict.verdict_id,
        verdict_date=out.verdict.verdict_date,
        store_id=out.verdict.store_id,
        sku_id=out.verdict.sku_id,
        reason_code=str(out.verdict.reason_code),
        idempotency_key=out.verdict.idempotency_key,
        notes=out.verdict.notes,
        idempotent_replay=out.idempotent_replay,
        state_reset_queued=reset_queued,
        effective_verdict_id=out.effective_verdict_id or out.verdict.verdict_id,
        superseded_by_conflict=out.superseded_by_conflict,
        stock_adjustment=(
            StockAdjustmentSummarySchema(
                adjustment_id=adj.adjustment_id,
                verdict_id=adj.verdict_id,
                adjustment_date=adj.adjustment_date,
                store_id=adj.store_id,
                sku_id=adj.sku_id,
                previous_on_hand=adj.previous_on_hand,
                new_on_hand=adj.new_on_hand,
                is_reverted=adj.is_reverted,
            )
            if adj is not None
            else None
        ),
        reorder_suggestion=(
            ReorderSuggestionSummarySchema(
                suggestion_id=reord.suggestion_id,
                verdict_id=reord.verdict_id,
                suggestion_date=reord.suggestion_date,
                store_id=reord.store_id,
                sku_id=reord.sku_id,
                expected_daily_demand=reord.expected_daily_demand,
                lead_time_days=reord.lead_time_days,
                suggested_qty=reord.suggested_qty,
            )
            if reord is not None
            else None
        ),
        created_at=out.verdict.created_at,
    )


@router.post("/{verdict_id}/undo", response_model=VerdictUndoResponseSchema)
async def undo_store_verdict(
    store_id: Annotated[str, Path(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    verdict_id: Annotated[str, Path(min_length=4, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    scope: Annotated[
        Scope,
        Depends(require_scope("POST", "/v1/stores/{store_id}/verdicts/{verdict_id}/undo")),
    ],
    service: Annotated[ClosureService, Depends(_get_service)],
) -> VerdictUndoResponseSchema:
    """Undo stock adjustment & filter reset within the undo window without mutating verdicts."""
    try:
        res = service.undo_verdict(scope=scope, store_id=store_id, verdict_id=verdict_id)
    except ScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except EntityMissingError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except UndoWindowExpiredError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc

    adj = res.reverted_adjustment
    return VerdictUndoResponseSchema(
        verdict_id=res.verdict_id,
        reverted_adjustment=(
            StockAdjustmentSummarySchema(
                adjustment_id=adj.adjustment_id,
                verdict_id=adj.verdict_id,
                adjustment_date=adj.adjustment_date,
                store_id=adj.store_id,
                sku_id=adj.sku_id,
                previous_on_hand=adj.previous_on_hand,
                new_on_hand=adj.new_on_hand,
                is_reverted=adj.is_reverted,
            )
            if adj is not None
            else None
        ),
        filter_state_restored=res.restored_filter_state is not None,
    )
