"""Authenticated read-only API endpoints for dates, prediction lists, series, and evidence."""

from __future__ import annotations

import datetime as dt
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict

from app.domain.scope import Scope
from app.repositories.base import ScopeError
from app.repositories.read_api import FileReadConfig, MissingArtifactError
from app.security.policy import require_scope
from app.services.read_api_service import ReadApiService
from app.settings import get_raw_data_dir, resolve_r1_data_dir, resolve_repo_path

router = APIRouter(prefix="/v1", tags=["read-api"])

StoreIdQuery = Annotated[
    str,
    Query(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$"),
]
SkuIdQuery = Annotated[
    str,
    Query(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$"),
]


class DatesResponseSchema(BaseModel):
    """Available prediction dates for a store."""

    model_config = ConfigDict(extra="forbid")

    store_id: str
    dates: list[dt.date]


class ReadListItemSchema(BaseModel):
    """One ranked candidate row enriched with master attributes and dev-only truth label."""

    model_config = ConfigDict(extra="forbid")

    rank: int
    sku_id: str
    sku_name: str
    category: str | None
    predicted_type: str
    confidence: float
    reason: str
    known_label: str | None


class ReadListResponseSchema(BaseModel):
    """Ranked 20-item daily list for a store and date."""

    model_config = ConfigDict(extra="forbid")

    store_id: str
    date: dt.date
    label_split: str | None
    items: list[ReadListItemSchema]


class SeriesPointSchema(BaseModel):
    """One daily observation row."""

    model_config = ConfigDict(extra="forbid")

    date: dt.date
    units_sold: float | None
    on_hand_eod: float | None
    on_promo: bool


class SkuSeriesResponseSchema(BaseModel):
    """Causal SKU-store history series plus baseline daily rate."""

    model_config = ConfigDict(extra="forbid")

    store_id: str
    sku_id: str
    end_date: dt.date
    usual_rate_28d: float | None
    silent_run_days: int
    rows: list[SeriesPointSchema]


class EvidenceResponseSchema(BaseModel):
    """Dev-split evaluation metrics summary (synthetic pack)."""

    model_config = ConfigDict(extra="forbid")

    file_date: dt.datetime
    report: dict[str, Any]


def get_read_api_config_from_app(request: Request) -> FileReadConfig:
    """Resolve configured read-API file locations from `app.state` or safe defaults."""
    cfg: FileReadConfig | None = getattr(request.app.state, "read_api_config", None)
    if cfg is not None:
        return cfg
    raw_dir = resolve_r1_data_dir(resolve_repo_path(get_raw_data_dir()))
    if not raw_dir.is_dir():
        raw_dir = Path(get_raw_data_dir())
    return FileReadConfig(
        raw_data_dir=raw_dir,
        predictions_dev_path=resolve_repo_path("./reports/R1_predictions_dev.csv"),
        predictions_test_path=resolve_repo_path("./submission/R1_predictions.csv"),
        evidence_score_path=resolve_repo_path("./reports/r1_dev_score.json"),
    )


def _get_service(request: Request) -> ReadApiService:
    return ReadApiService(get_read_api_config_from_app(request))


@router.get("/dates", response_model=DatesResponseSchema)
async def get_dates(
    store_id: StoreIdQuery,
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/dates"))],
    service: Annotated[ReadApiService, Depends(_get_service)],
) -> DatesResponseSchema:
    """List dates with predictions for `store_id`."""
    try:
        dates = service.list_dates(scope, store_id=store_id)
    except ScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except MissingArtifactError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return DatesResponseSchema(store_id=store_id, dates=dates)


@router.get("/lists", response_model=ReadListResponseSchema)
async def get_lists(
    store_id: StoreIdQuery,
    target_date: Annotated[
        dt.date,
        Query(alias="date", ge=dt.date(2000, 1, 1), le=dt.date(2100, 1, 1)),
    ],
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/lists"))],
    service: Annotated[ReadApiService, Depends(_get_service)],
) -> ReadListResponseSchema:
    """Return up to 20 ranked predictions for `(store_id, date)`."""
    try:
        res = service.get_daily_list(scope, store_id=store_id, target_date=target_date)
    except ScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except MissingArtifactError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return ReadListResponseSchema(
        store_id=res.store_id,
        date=res.target_date,
        label_split=res.label_split,
        items=[
            ReadListItemSchema(
                rank=item.rank,
                sku_id=item.sku_id,
                sku_name=item.sku_name,
                category=item.category,
                predicted_type=item.predicted_type,
                confidence=item.confidence,
                reason=item.reason,
                known_label=item.known_label,
            )
            for item in res.items
        ],
    )


@router.get("/series", response_model=SkuSeriesResponseSchema)
async def get_series(
    store_id: StoreIdQuery,
    sku_id: SkuIdQuery,
    end_date: Annotated[
        dt.date,
        Query(ge=dt.date(2000, 1, 1), le=dt.date(2100, 1, 1)),
    ],
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/series"))],
    service: Annotated[ReadApiService, Depends(_get_service)],
    days: Annotated[int, Query(ge=1, le=120)] = 60,
) -> SkuSeriesResponseSchema:
    """Return causal sales/inventory series up to `end_date` for `(store_id, sku_id)`."""
    try:
        res = service.get_sku_series(
            scope,
            store_id=store_id,
            sku_id=sku_id,
            end_date=end_date,
            days=days,
        )
    except ScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except MissingArtifactError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return SkuSeriesResponseSchema(
        store_id=res.store_id,
        sku_id=res.sku_id,
        end_date=res.end_date,
        usual_rate_28d=res.usual_rate_28d,
        silent_run_days=res.silent_run_days,
        rows=[
            SeriesPointSchema(
                date=pt.obs_date,
                units_sold=pt.units_sold,
                on_hand_eod=pt.on_hand_eod,
                on_promo=pt.on_promo,
            )
            for pt in res.rows
        ],
    )


@router.get("/evidence", response_model=EvidenceResponseSchema)
async def get_evidence(
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/evidence"))],
    service: Annotated[ReadApiService, Depends(_get_service)],
) -> EvidenceResponseSchema:
    """Return dev evaluation score summary (`r1_dev_score.json`)."""
    del scope
    try:
        res = service.get_evidence()
    except MissingArtifactError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return EvidenceResponseSchema(file_date=res.file_date, report=res.report)
