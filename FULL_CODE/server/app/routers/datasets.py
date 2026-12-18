"""Admin-only versioned dataset upload and pure engine re-run endpoints."""

from __future__ import annotations

import datetime as dt
import tempfile
import time
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, status
from fastapi import Path as PathParam
from pydantic import BaseModel, BeforeValidator, ConfigDict, Field

from app.domain.models import DatasetRecord, DatasetRunRecord, DatasetRunStatus
from app.logging import HealthMetrics
from app.routers.schemas import PaginationLimit, PaginationOffset, SafeIdStr
from app.security.policy import AuthContext, get_session_factory_from_app, require_policy
from app.services.dataset_service import (
    ActiveRunConflictError,
    DatasetNotFoundError,
    DatasetService,
    DatasetValidationError,
    ScopeError,
)
from app.services.dataset_upload_stream import (
    MultipartStreamError,
    PayloadTooLargeStreamError,
    stream_multipart_to_dir,
)

datasets_router = APIRouter(prefix="/v1/datasets", tags=["datasets"])
runs_router = APIRouter(prefix="/v1/runs", tags=["datasets"])


def _empty_str_to_none(val: Any) -> Any:
    if isinstance(val, str) and val.strip() == "":
        return None
    return val


OptionalDateQuery = Annotated[
    dt.date | None,
    BeforeValidator(_empty_str_to_none),
]
OptionalSafeIdQuery = Annotated[
    SafeIdStr | None,
    BeforeValidator(_empty_str_to_none),
]


class DatasetSummarySchema(BaseModel):
    """Explicit allow-listed metadata for an immutable uploaded dataset version."""

    model_config = ConfigDict(extra="forbid")

    dataset_id: str
    name: str
    sha256: str
    byte_size: int
    row_count: int
    date_min: dt.date | None
    date_max: dt.date | None
    store_count: int
    sku_count: int
    status: str
    validation_report_path: str | None
    uploaded_by: str
    created_at: dt.datetime
    schema_map_version: int
    has_labels: bool
    metadata: dict[str, Any]
    idempotent_replay: bool = False


class DatasetListResponseSchema(BaseModel):
    """Paginated uploaded dataset versions."""

    model_config = ConfigDict(extra="forbid")

    limit: int
    offset: int
    items: list[DatasetSummarySchema]


class DatasetRunSummarySchema(BaseModel):
    """Allow-listed run metadata, checkpoint progress, and optional measured accuracy."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    dataset_id: str
    config_name: str
    config_hash: str
    code_version: str
    as_of_from: dt.date | None
    as_of_to: dt.date | None
    status: str
    progress: float
    started_at: dt.datetime
    finished_at: dt.datetime | None
    result_hash: str | None
    report_path: str | None
    accuracy_status: str
    precision_at_20: float | None
    summary: dict[str, Any]
    idempotent_replay: bool = False


class DatasetDetailResponseSchema(BaseModel):
    """Dataset version detail paired with its recorded reproducible runs."""

    model_config = ConfigDict(extra="forbid")

    dataset: DatasetSummarySchema
    runs: list[DatasetRunSummarySchema]


class DatasetRunCreateRequestSchema(BaseModel):
    """Strict payload requesting a reproducible pure-engine run on an uploaded dataset."""

    model_config = ConfigDict(extra="forbid")

    config_name: str = Field(
        default="default",
        min_length=1,
        max_length=64,
        pattern=r"^[a-z0-9_-]+$",
    )
    as_of_from: dt.date | None = Field(default=None, ge=dt.date(2000, 1, 1), le=dt.date(2100, 1, 1))
    as_of_to: dt.date | None = Field(default=None, ge=dt.date(2000, 1, 1), le=dt.date(2100, 1, 1))
    background: bool = True


class DatasetRunResultItemSchema(BaseModel):
    """Allow-listed single store-date-SKU output item for a dataset run."""

    model_config = ConfigDict(extra="forbid")

    result_id: str
    run_id: str
    date: dt.date
    store_id: str
    sku_id: str
    rank: int
    score: float
    predicted_type: str
    reason: str
    evidence_status: str
    evidence: dict[str, Any]


class DatasetRunListsResponseSchema(BaseModel):
    """Paginated ranked / `low_evidence` lists for a single `dataset_run`."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    status: str
    accuracy_status: str
    precision_at_20: float | None
    limit: int
    offset: int
    items: list[DatasetRunResultItemSchema]


def _get_service(request: Request) -> DatasetService:
    return DatasetService(get_session_factory_from_app(request))


def _get_uploads_dir(request: Request) -> Path:
    u_dir: Path | None = getattr(request.app.state, "uploads_dir", None)
    if u_dir is not None:
        return u_dir
    pq_dir: Path | None = getattr(request.app.state, "parquet_dir", None)
    if pq_dir is not None:
        return pq_dir / "uploads"
    raise RuntimeError("Application uploads_dir is not initialized.")


def _get_max_upload_bytes(request: Request) -> int:
    val = getattr(request.app.state, "max_upload_bytes", None)
    return int(val) if val is not None else 500 * 1024 * 1024


def _to_dataset_schema(
    ds: DatasetRecord, *, idempotent_replay: bool = False
) -> DatasetSummarySchema:
    return DatasetSummarySchema(
        dataset_id=ds.dataset_id,
        name=ds.name,
        sha256=ds.sha256,
        byte_size=ds.byte_size,
        row_count=ds.row_count,
        date_min=ds.date_min,
        date_max=ds.date_max,
        store_count=ds.store_count,
        sku_count=ds.sku_count,
        status=str(ds.status),
        validation_report_path=ds.validation_report_path,
        uploaded_by=ds.uploaded_by,
        created_at=ds.created_at,
        schema_map_version=ds.schema_map_version,
        has_labels=ds.has_labels,
        metadata=dict(ds.metadata),
        idempotent_replay=idempotent_replay,
    )


def _to_run_schema(
    run: DatasetRunRecord, *, idempotent_replay: bool = False
) -> DatasetRunSummarySchema:
    return DatasetRunSummarySchema(
        run_id=run.run_id,
        dataset_id=run.dataset_id,
        config_name=run.config_name,
        config_hash=run.config_hash,
        code_version=run.code_version,
        as_of_from=run.as_of_from,
        as_of_to=run.as_of_to,
        status=str(run.status),
        progress=run.progress,
        started_at=run.started_at,
        finished_at=run.finished_at,
        result_hash=run.result_hash,
        report_path=run.report_path,
        accuracy_status=run.accuracy_status,
        precision_at_20=run.precision_at_20 if run.accuracy_status == "measured" else None,
        summary=dict(run.summary),
        idempotent_replay=idempotent_replay,
    )


@datasets_router.post("", response_model=DatasetSummarySchema, status_code=status.HTTP_201_CREATED)
async def upload_dataset(
    request: Request,
    ctx: Annotated[AuthContext, Depends(require_policy("POST", "/v1/datasets"))],
    service: Annotated[DatasetService, Depends(_get_service)],
) -> DatasetSummarySchema:
    """Stream multipart dataset upload, validate via `schema_map.yaml`, and archive by SHA-256."""
    max_bytes = _get_max_upload_bytes(request)
    uploads_dir = _get_uploads_dir(request)
    with tempfile.TemporaryDirectory(prefix="pr_upload_stream_") as tmp_dir:
        try:
            parsed = await stream_multipart_to_dir(
                request,
                staging_dir=Path(tmp_dir),
                max_upload_bytes=max_bytes,
            )
        except PayloadTooLargeStreamError as exc:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail=str(exc)
            ) from exc
        except MultipartStreamError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
            ) from exc

        try:
            ds, replayed = service.upload_dataset(
                scope=ctx.scope,
                parsed=parsed,
                uploads_dir=uploads_dir,
                max_upload_bytes=max_bytes,
            )
        except PermissionError as exc:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
        except DatasetValidationError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
            ) from exc
    return _to_dataset_schema(ds, idempotent_replay=replayed)


@datasets_router.get("", response_model=DatasetListResponseSchema)
async def list_datasets(
    ctx: Annotated[AuthContext, Depends(require_policy("GET", "/v1/datasets"))],
    service: Annotated[DatasetService, Depends(_get_service)],
    limit: PaginationLimit = 50,
    offset: PaginationOffset = 0,
) -> DatasetListResponseSchema:
    """List immutable dataset versions newest first."""
    try:
        rows = service.list_datasets(ctx.scope, limit=limit, offset=offset)
    except ScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return DatasetListResponseSchema(
        limit=limit,
        offset=offset,
        items=[_to_dataset_schema(d) for d in rows],
    )


@datasets_router.get("/{dataset_id}", response_model=DatasetDetailResponseSchema)
async def get_dataset(
    dataset_id: Annotated[str, PathParam(min_length=4, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    ctx: Annotated[AuthContext, Depends(require_policy("GET", "/v1/datasets/{dataset_id}"))],
    service: Annotated[DatasetService, Depends(_get_service)],
) -> DatasetDetailResponseSchema:
    """Return metadata and run history for a single dataset version."""
    try:
        ds, runs = service.get_dataset_detail(ctx.scope, dataset_id=dataset_id)
    except ScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except DatasetNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return DatasetDetailResponseSchema(
        dataset=_to_dataset_schema(ds),
        runs=[_to_run_schema(r) for r in runs],
    )


@datasets_router.post(
    "/{dataset_id}/runs",
    response_model=DatasetRunSummarySchema,
    status_code=status.HTTP_201_CREATED,
)
async def create_dataset_run(
    dataset_id: Annotated[str, PathParam(min_length=4, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    payload: DatasetRunCreateRequestSchema,
    background_tasks: BackgroundTasks,
    request: Request,
    ctx: Annotated[AuthContext, Depends(require_policy("POST", "/v1/datasets/{dataset_id}/runs"))],
    service: Annotated[DatasetService, Depends(_get_service)],
) -> DatasetRunSummarySchema:
    """Start or replay a reproducible pure-engine run on an uploaded dataset version."""
    try:
        run, reused = service.trigger_run(
            scope=ctx.scope,
            dataset_id=dataset_id,
            config_name=payload.config_name,
            as_of_from=payload.as_of_from,
            as_of_to=payload.as_of_to,
        )
    except (PermissionError, ScopeError) as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except DatasetNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ActiveRunConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except DatasetValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc

    metrics: HealthMetrics | None = getattr(request.app.state, "health_metrics", None)
    if run.status in {DatasetRunStatus.QUEUED, DatasetRunStatus.RUNNING}:
        if payload.background:

            def _run_ds_timed() -> None:
                started = time.perf_counter()
                service.execute_run_safe(scope=ctx.scope, run_id=run.run_id)
                if metrics is not None:
                    metrics.record_job_duration((time.perf_counter() - started) * 1000.0)

            background_tasks.add_task(_run_ds_timed)
        else:
            started = time.perf_counter()
            run = service.execute_run(scope=ctx.scope, run_id=run.run_id)
            if metrics is not None:
                metrics.record_job_duration((time.perf_counter() - started) * 1000.0)

    return _to_run_schema(run, idempotent_replay=reused)


@runs_router.get("/{run_id}", response_model=DatasetRunSummarySchema)
async def get_run_detail(
    run_id: Annotated[str, PathParam(min_length=4, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    ctx: Annotated[AuthContext, Depends(require_policy("GET", "/v1/runs/{run_id}"))],
    service: Annotated[DatasetService, Depends(_get_service)],
) -> DatasetRunSummarySchema:
    """Return status, progress, result hash, and honesty-labelled accuracy for one run."""
    try:
        run = service.get_run(ctx.scope, run_id=run_id)
    except ScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except DatasetNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return _to_run_schema(run)


@runs_router.get("/{run_id}/lists", response_model=DatasetRunListsResponseSchema)
async def list_run_results(
    run_id: Annotated[str, PathParam(min_length=4, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    ctx: Annotated[AuthContext, Depends(require_policy("GET", "/v1/runs/{run_id}/lists"))],
    service: Annotated[DatasetService, Depends(_get_service)],
    target_date: Annotated[OptionalDateQuery, Query(alias="date")] = None,
    store_id: Annotated[OptionalSafeIdQuery, Query()] = None,
    limit: PaginationLimit = 50,
    offset: PaginationOffset = 0,
) -> DatasetRunListsResponseSchema:
    """Return paginated ranked or `low_evidence` items produced by `run_id`."""
    try:
        run = service.get_run(ctx.scope, run_id=run_id)
        rows = service.list_run_lists(
            ctx.scope,
            run_id=run_id,
            target_date=target_date,
            store_id=store_id,
            limit=limit,
            offset=offset,
        )
    except ScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except DatasetNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return DatasetRunListsResponseSchema(
        run_id=run.run_id,
        status=str(run.status),
        accuracy_status=run.accuracy_status,
        precision_at_20=run.precision_at_20 if run.accuracy_status == "measured" else None,
        limit=limit,
        offset=offset,
        items=[
            DatasetRunResultItemSchema(
                result_id=r.result_id,
                run_id=r.run_id,
                date=r.result_date,
                store_id=r.store_id,
                sku_id=r.sku_id,
                rank=r.rank,
                score=r.score,
                predicted_type=r.predicted_type,
                reason=r.reason,
                evidence_status=r.evidence_status,
                evidence=dict(r.evidence),
            )
            for r in rows
        ],
    )


@runs_router.post("/{run_id}/cancel", response_model=DatasetRunSummarySchema)
async def cancel_dataset_run(
    run_id: Annotated[str, PathParam(min_length=4, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    ctx: Annotated[AuthContext, Depends(require_policy("POST", "/v1/runs/{run_id}/cancel"))],
    service: Annotated[DatasetService, Depends(_get_service)],
) -> DatasetRunSummarySchema:
    """Cancel a queued or running dataset analysis job."""
    try:
        cancelled = service.cancel_run(ctx.scope, run_id=run_id)
    except (PermissionError, ScopeError) as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except DatasetNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return _to_run_schema(cancelled)
