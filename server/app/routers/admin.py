"""Thin admin-only API router (`/v1/admin/*`) enforcing ADMIN role, CSRF, and allow-lists."""

from __future__ import annotations

import datetime as dt
import time
from typing import Annotated, Any

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    HTTPException,
    Path,
    Query,
    Request,
    status,
)
from pydantic import BaseModel, ConfigDict, Field

from app.domain.models import AccessRequestStatus, JobStatus
from app.logging import HealthMetrics
from app.routers.schemas import (
    PaginationLimit,
    PaginationOffset,
    SafeIdStr,
    get_parquet_dir_from_app,
    get_raw_store_dir_from_app,
    get_reports_dir_from_app,
    get_samples_dir_from_app,
)
from app.security.policy import AuthContext, get_session_factory_from_app, require_policy
from app.services.admin_service import AdminService
from app.services.detection_service import JobTimeoutError
from app.services.ingest import QualityGateError, UploadSafetyError
from app.services.job_service import StoreLockBusyError

router = APIRouter(prefix="/v1/admin", tags=["admin"])


class AdminUserItemSchema(BaseModel):
    """Explicit allow-list for user listing (password hashes never exposed)."""

    model_config = ConfigDict(extra="forbid")

    user_id: str
    username: str
    role: str
    is_active: bool
    store_ids: list[str]
    created_at: dt.datetime


class AdminUserListResponseSchema(BaseModel):
    """Paginated admin user summary list."""

    model_config = ConfigDict(extra="forbid")

    limit: int
    offset: int
    items: list[AdminUserItemSchema]


class AdminInviteItemSchema(BaseModel):
    """Explicit allow-list for invite listing (code hashes never exposed)."""

    model_config = ConfigDict(extra="forbid")

    invite_id: str
    role: str
    store_ids: list[str]
    expires_at: dt.datetime
    is_used: bool
    used_at: dt.datetime | None
    created_by: str
    created_at: dt.datetime


class AdminInviteListResponseSchema(BaseModel):
    """Paginated invite history list."""

    model_config = ConfigDict(extra="forbid")

    limit: int
    offset: int
    items: list[AdminInviteItemSchema]


class AdminAccessRequestItemSchema(BaseModel):
    """Allow-listed access request item."""

    model_config = ConfigDict(extra="forbid")

    request_id: str
    username: str
    note: str
    status: str
    assigned_role: str | None
    assigned_store_ids: list[str]
    reviewed_by: str | None
    reviewed_at: dt.datetime | None
    created_at: dt.datetime


class AdminAccessRequestListResponseSchema(BaseModel):
    """Paginated access requests list."""

    model_config = ConfigDict(extra="forbid")

    limit: int
    offset: int
    items: list[AdminAccessRequestItemSchema]


class AdminUploadRequestSchema(BaseModel):
    """Strict bounded raw CSV upload payload (UTF-8 text) for admin ingest."""

    model_config = ConfigDict(extra="forbid")

    filename: str = Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_.-]+$")
    content_text: str = Field(min_length=1, max_length=2_000_000)
    override_gates: bool = False
    override_reason: str | None = Field(default=None, max_length=300)


class AdminIngestRunItemSchema(BaseModel):
    """Explicit allow-listed ingest run metadata."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    adapter_name: str
    file_sha256: str
    rows_in: int
    rows_out: int
    rows_quarantined: int
    status: str
    started_at: dt.datetime
    finished_at: dt.datetime | None


class AdminIngestRunListResponseSchema(BaseModel):
    """Paginated ingest runs."""

    model_config = ConfigDict(extra="forbid")

    limit: int
    offset: int
    items: list[AdminIngestRunItemSchema]


class AdminQuarantineRowSchema(BaseModel):
    """Allow-listed quarantined row detail."""

    model_config = ConfigDict(extra="forbid")

    quarantine_id: str
    run_id: str
    row_number: int
    reason: str
    raw_payload: dict[str, Any]
    created_at: dt.datetime


class AdminQuarantineListResponseSchema(BaseModel):
    """Paginated quarantine rows for a specific ingest run."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    limit: int
    offset: int
    items: list[AdminQuarantineRowSchema]


class AdminUploadResponseSchema(BaseModel):
    """Ingest outcome summary after safe upload processing."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    status: str
    file_sha256: str
    rows_in: int
    rows_out: int
    rows_quarantined: int
    quarantine_rate: float
    missing_day_rate: float
    duplicate_count: int
    impossible_value_count: int
    formula_injection_count: int
    message: str


class AdminConfigCreateRequestSchema(BaseModel):
    """Strict payload creating an immutable versioned config snapshot."""

    model_config = ConfigDict(extra="forbid")

    payload: dict[str, Any] = Field(min_length=1)


class AdminConfigItemSchema(BaseModel):
    """Allow-listed config version snapshot."""

    model_config = ConfigDict(extra="forbid")

    config_id: str
    version: int
    payload: dict[str, Any]
    created_by: str
    created_at: dt.datetime


class AdminConfigListResponseSchema(BaseModel):
    """Paginated config versions."""

    model_config = ConfigDict(extra="forbid")

    limit: int
    offset: int
    items: list[AdminConfigItemSchema]


class AdminAuditItemSchema(BaseModel):
    """Allow-listed hash-chained audit entry."""

    model_config = ConfigDict(extra="forbid")

    audit_id: str
    seq: int
    actor_user_id: str | None
    action: str
    target_type: str
    target_id: str
    details: dict[str, Any]
    entry_hash: str
    created_at: dt.datetime


class AdminAuditListResponseSchema(BaseModel):
    """Paginated audit log entries paired with tamper-evidence verification result."""

    model_config = ConfigDict(extra="forbid")

    limit: int
    offset: int
    chain_valid: bool
    entries_checked: int
    items: list[AdminAuditItemSchema]


class AdminDataHealthResponseSchema(BaseModel):
    """Database table counts, ingest state, audit integrity, and artifact availability."""

    model_config = ConfigDict(extra="forbid")

    table_counts: dict[str, int]
    latest_ingest: AdminIngestRunItemSchema | None
    audit_chain_valid: bool
    artifacts_present: dict[str, bool]


class AdminRunDetectRequestSchema(BaseModel):
    """Strict trigger payload for running detection pipeline on demand or in background."""

    model_config = ConfigDict(extra="forbid")

    use_sample: bool = True
    background: bool = False
    target_date: dt.date | None = Field(
        default=None, ge=dt.date(2000, 1, 1), le=dt.date(2100, 1, 1)
    )
    store_id: SafeIdStr | None = None
    timeout_seconds: float = Field(default=120.0, ge=0.01, le=3600.0)
    idempotency_key: str | None = Field(
        default=None,
        min_length=4,
        max_length=128,
        pattern=r"^[A-Za-z0-9_.:-]+$",
    )


class AdminRunDetectResponseSchema(BaseModel):
    """Result summary from a synchronous or background detection job trigger."""

    model_config = ConfigDict(extra="forbid")

    job_id: str
    status: str
    source: str
    candidates_written: int
    chart_points_written: int


class AdminJobItemSchema(BaseModel):
    """Allow-listed operational job run summary with checkpoint and non-secret diagnostics."""

    model_config = ConfigDict(extra="forbid")

    job_id: str
    job_type: str
    idempotency_key: str
    status: str
    checkpoint: dict[str, Any]
    error_message: str | None
    source: str
    started_at: dt.datetime
    updated_at: dt.datetime
    finished_at: dt.datetime | None


class AdminJobListResponseSchema(BaseModel):
    """Paginated operational job history."""

    model_config = ConfigDict(extra="forbid")

    limit: int
    offset: int
    items: list[AdminJobItemSchema]


class AdminJobDurationsSchema(BaseModel):
    """Elapsed job duration statistics in milliseconds."""

    model_config = ConfigDict(extra="forbid")

    count: int
    total_ms: float
    avg_ms: float
    max_ms: float
    last_ms: float | None


class AdminQuarantineRateSchema(BaseModel):
    """Aggregated quarantine rate telemetry across ingest runs."""

    model_config = ConfigDict(extra="forbid")

    overall_rate: float
    latest_rate: float | None
    total_rows_in: int
    total_rows_quarantined: int
    ingest_runs_count: int


class AdminOperationalHealthResponseSchema(BaseModel):
    """Admin-only operational telemetry counters (zero secrets or PII)."""

    model_config = ConfigDict(extra="forbid")

    requests: int
    failures: int
    auth_failures: int
    job_durations: AdminJobDurationsSchema
    quarantine_rate: AdminQuarantineRateSchema


def _get_service(request: Request) -> AdminService:
    return AdminService(get_session_factory_from_app(request))


@router.get("/users", response_model=AdminUserListResponseSchema)
async def list_users(
    ctx: Annotated[AuthContext, Depends(require_policy("GET", "/v1/admin/users"))],
    service: Annotated[AdminService, Depends(_get_service)],
    limit: PaginationLimit = 50,
    offset: PaginationOffset = 0,
) -> AdminUserListResponseSchema:
    """List users within admin view (never exposing password hashes)."""
    del ctx
    rows = service.list_users(limit=limit, offset=offset)
    return AdminUserListResponseSchema(
        limit=limit,
        offset=offset,
        items=[
            AdminUserItemSchema(
                user_id=u.user_id,
                username=u.username,
                role=str(u.role),
                is_active=u.is_active,
                store_ids=list(stores),
                created_at=u.created_at,
            )
            for u, stores in rows
        ],
    )


@router.get("/invites", response_model=AdminInviteListResponseSchema)
async def list_invites(
    ctx: Annotated[AuthContext, Depends(require_policy("GET", "/v1/admin/invites"))],
    service: Annotated[AdminService, Depends(_get_service)],
    limit: PaginationLimit = 50,
    offset: PaginationOffset = 0,
) -> AdminInviteListResponseSchema:
    """List invites (never exposing code hashes)."""
    del ctx
    rows = service.list_invites(limit=limit, offset=offset)
    return AdminInviteListResponseSchema(
        limit=limit,
        offset=offset,
        items=[
            AdminInviteItemSchema(
                invite_id=inv.invite_id,
                role=str(inv.role),
                store_ids=list(inv.store_ids),
                expires_at=inv.expires_at,
                is_used=inv.used_at is not None,
                used_at=inv.used_at,
                created_by=inv.created_by,
                created_at=inv.created_at,
            )
            for inv in rows
        ],
    )


@router.get("/access-requests", response_model=AdminAccessRequestListResponseSchema)
async def list_access_requests(
    ctx: Annotated[AuthContext, Depends(require_policy("GET", "/v1/admin/access-requests"))],
    service: Annotated[AdminService, Depends(_get_service)],
    status_filter: Annotated[AccessRequestStatus | None, Query(alias="status")] = None,
    limit: PaginationLimit = 50,
    offset: PaginationOffset = 0,
) -> AdminAccessRequestListResponseSchema:
    """List pending or resolved access requests."""
    del ctx
    rows = service.list_access_requests(status=status_filter, limit=limit, offset=offset)
    return AdminAccessRequestListResponseSchema(
        limit=limit,
        offset=offset,
        items=[
            AdminAccessRequestItemSchema(
                request_id=r.request_id,
                username=r.username,
                note=r.note,
                status=str(r.status),
                assigned_role=str(r.assigned_role) if r.assigned_role is not None else None,
                assigned_store_ids=list(r.assigned_store_ids),
                reviewed_by=r.reviewed_by,
                reviewed_at=r.reviewed_at,
                created_at=r.created_at,
            )
            for r in rows
        ],
    )


@router.post(
    "/uploads",
    response_model=AdminUploadResponseSchema,
    status_code=status.HTTP_201_CREATED,
)
async def upload_raw_dataset(
    payload: AdminUploadRequestSchema,
    request: Request,
    ctx: Annotated[AuthContext, Depends(require_policy("POST", "/v1/admin/uploads"))],
    service: Annotated[AdminService, Depends(_get_service)],
) -> AdminUploadResponseSchema:
    """Safely validate, quarantine bad rows, archive by SHA-256, and ingest raw data."""
    try:
        outcome = service.upload_raw_bytes(
            filename=payload.filename,
            content=payload.content_text.encode("utf-8"),
            actor_user_id=ctx.user.user_id,
            raw_store_dir=get_raw_store_dir_from_app(request),
            parquet_dir=get_parquet_dir_from_app(request),
            reports_dir=get_reports_dir_from_app(request),
            override_gates=payload.override_gates,
            override_reason=payload.override_reason,
        )
    except (UploadSafetyError, QualityGateError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    return AdminUploadResponseSchema(
        run_id=outcome.run_id,
        status=outcome.status,
        file_sha256=outcome.file_sha256,
        rows_in=outcome.rows_in,
        rows_out=outcome.rows_out,
        rows_quarantined=outcome.rows_quarantined,
        quarantine_rate=outcome.quarantine_rate,
        missing_day_rate=outcome.missing_day_rate,
        duplicate_count=outcome.duplicate_count,
        impossible_value_count=outcome.impossible_value_count,
        formula_injection_count=outcome.formula_injection_count,
        message=outcome.message,
    )


@router.get("/ingest-runs", response_model=AdminIngestRunListResponseSchema)
async def list_ingest_runs(
    ctx: Annotated[AuthContext, Depends(require_policy("GET", "/v1/admin/ingest-runs"))],
    service: Annotated[AdminService, Depends(_get_service)],
    limit: PaginationLimit = 50,
    offset: PaginationOffset = 0,
) -> AdminIngestRunListResponseSchema:
    """Return paginated ingest runs."""
    del ctx
    rows = service.list_ingest_runs(limit=limit, offset=offset)
    return AdminIngestRunListResponseSchema(
        limit=limit,
        offset=offset,
        items=[
            AdminIngestRunItemSchema(
                run_id=r.run_id,
                adapter_name=r.adapter_name,
                file_sha256=r.file_sha256,
                rows_in=r.rows_in,
                rows_out=r.rows_out,
                rows_quarantined=r.rows_quarantined,
                status=r.status,
                started_at=r.started_at,
                finished_at=r.finished_at,
            )
            for r in rows
        ],
    )


@router.get(
    "/ingest-runs/{run_id}/quarantine",
    response_model=AdminQuarantineListResponseSchema,
)
async def list_quarantine_rows(
    run_id: Annotated[str, Path(min_length=4, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    ctx: Annotated[
        AuthContext,
        Depends(require_policy("GET", "/v1/admin/ingest-runs/{run_id}/quarantine")),
    ],
    service: Annotated[AdminService, Depends(_get_service)],
    limit: PaginationLimit = 100,
    offset: PaginationOffset = 0,
) -> AdminQuarantineListResponseSchema:
    """Return quarantined invalid rows for a specific ingest run."""
    del ctx
    rows = service.list_quarantine_rows(run_id=run_id, limit=limit, offset=offset)
    return AdminQuarantineListResponseSchema(
        run_id=run_id,
        limit=limit,
        offset=offset,
        items=[
            AdminQuarantineRowSchema(
                quarantine_id=q.quarantine_id,
                run_id=q.run_id,
                row_number=q.row_number,
                reason=q.reason,
                raw_payload=dict(q.raw_payload),
                created_at=q.created_at,
            )
            for q in rows
        ],
    )


@router.get("/config-versions", response_model=AdminConfigListResponseSchema)
async def list_config_versions(
    ctx: Annotated[AuthContext, Depends(require_policy("GET", "/v1/admin/config-versions"))],
    service: Annotated[AdminService, Depends(_get_service)],
    limit: PaginationLimit = 50,
    offset: PaginationOffset = 0,
) -> AdminConfigListResponseSchema:
    """List saved config snapshots newest first."""
    del ctx
    rows = service.list_config_versions(limit=limit, offset=offset)
    return AdminConfigListResponseSchema(
        limit=limit,
        offset=offset,
        items=[
            AdminConfigItemSchema(
                config_id=c.config_id,
                version=c.version,
                payload=dict(c.payload),
                created_by=c.created_by,
                created_at=c.created_at,
            )
            for c in rows
        ],
    )


@router.post(
    "/config-versions",
    response_model=AdminConfigItemSchema,
    status_code=status.HTTP_201_CREATED,
)
async def create_config_version(
    payload: AdminConfigCreateRequestSchema,
    ctx: Annotated[AuthContext, Depends(require_policy("POST", "/v1/admin/config-versions"))],
    service: Annotated[AdminService, Depends(_get_service)],
) -> AdminConfigItemSchema:
    """Create a new versioned engine configuration snapshot and audit entry."""
    saved = service.create_config_version(
        payload=payload.payload,
        actor_user_id=ctx.user.user_id,
    )
    return AdminConfigItemSchema(
        config_id=saved.config_id,
        version=saved.version,
        payload=dict(saved.payload),
        created_by=saved.created_by,
        created_at=saved.created_at,
    )


@router.get("/audit", response_model=AdminAuditListResponseSchema)
async def list_audit_entries(
    ctx: Annotated[AuthContext, Depends(require_policy("GET", "/v1/admin/audit"))],
    service: Annotated[AdminService, Depends(_get_service)],
    limit: PaginationLimit = 100,
    offset: PaginationOffset = 0,
) -> AdminAuditListResponseSchema:
    """List paginated tamper-evident audit entries plus chain verification status."""
    del ctx
    rows, ver = service.list_audit_entries(limit=limit, offset=offset)
    return AdminAuditListResponseSchema(
        limit=limit,
        offset=offset,
        chain_valid=ver.is_valid,
        entries_checked=ver.entries_checked,
        items=[
            AdminAuditItemSchema(
                audit_id=e.audit_id,
                seq=e.seq,
                actor_user_id=e.actor_user_id,
                action=e.action,
                target_type=e.target_type,
                target_id=e.target_id,
                details=dict(e.details),
                entry_hash=e.entry_hash,
                created_at=e.created_at,
            )
            for e in rows
        ],
    )


@router.get("/data-health", response_model=AdminDataHealthResponseSchema)
async def get_data_health(
    request: Request,
    ctx: Annotated[AuthContext, Depends(require_policy("GET", "/v1/admin/data-health"))],
    service: Annotated[AdminService, Depends(_get_service)],
) -> AdminDataHealthResponseSchema:
    """Return DB table counts, latest ingest status, audit chain status, and report availability."""
    del ctx
    health = service.get_data_health(reports_dir=get_reports_dir_from_app(request))
    li = health.latest_ingest
    return AdminDataHealthResponseSchema(
        table_counts=health.table_counts,
        latest_ingest=(
            AdminIngestRunItemSchema(
                run_id=li.run_id,
                adapter_name=li.adapter_name,
                file_sha256=li.file_sha256,
                rows_in=li.rows_in,
                rows_out=li.rows_out,
                rows_quarantined=li.rows_quarantined,
                status=li.status,
                started_at=li.started_at,
                finished_at=li.finished_at,
            )
            if li is not None
            else None
        ),
        audit_chain_valid=health.audit_chain_valid,
        artifacts_present=health.artifacts_present,
    )


@router.post("/run-detect-now", response_model=AdminRunDetectResponseSchema)
async def run_detect_now(
    payload: AdminRunDetectRequestSchema,
    background_tasks: BackgroundTasks,
    request: Request,
    ctx: Annotated[AuthContext, Depends(require_policy("POST", "/v1/admin/run-detect-now"))],
    service: Annotated[AdminService, Depends(_get_service)],
) -> AdminRunDetectResponseSchema:
    """Execute or enqueue an idempotent, store-locked detection job."""
    parquet_dir = get_parquet_dir_from_app(request)
    samples_dir = get_samples_dir_from_app(request)
    metrics: HealthMetrics | None = getattr(request.app.state, "health_metrics", None)
    if payload.background:
        job, _reused = service.queue_detect_job(
            actor_user_id=ctx.user.user_id,
            use_sample=payload.use_sample,
            target_date=payload.target_date,
            store_id=payload.store_id,
            timeout_seconds=payload.timeout_seconds,
            idempotency_key=payload.idempotency_key,
        )
        if job.status != JobStatus.COMPLETED:

            def _run_bg_timed() -> None:
                started = time.perf_counter()
                service.run_detect_background_safe(
                    job_id=job.job_id,
                    parquet_dir=parquet_dir,
                    samples_dir=samples_dir,
                    use_sample=payload.use_sample,
                    target_date=payload.target_date,
                    store_id=payload.store_id,
                    timeout_seconds=payload.timeout_seconds,
                    actor_user_id=ctx.user.user_id,
                )
                if metrics is not None:
                    metrics.record_job_duration((time.perf_counter() - started) * 1000.0)

            background_tasks.add_task(_run_bg_timed)
        return AdminRunDetectResponseSchema(
            job_id=job.job_id,
            status=str(job.status),
            source=str(job.source),
            candidates_written=int(job.checkpoint.get("candidates_written", 0)),
            chart_points_written=int(job.checkpoint.get("chart_points_written", 0)),
        )

    started = time.perf_counter()
    try:
        out = service.run_detect_now(
            actor_user_id=ctx.user.user_id,
            parquet_dir=parquet_dir,
            samples_dir=samples_dir,
            use_sample=payload.use_sample,
            target_date=payload.target_date,
            store_id=payload.store_id,
            timeout_seconds=payload.timeout_seconds,
            idempotency_key=payload.idempotency_key,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except StoreLockBusyError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except JobTimeoutError as exc:
        raise HTTPException(status_code=status.HTTP_504_GATEWAY_TIMEOUT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc
    if metrics is not None:
        metrics.record_job_duration((time.perf_counter() - started) * 1000.0)
    return AdminRunDetectResponseSchema(
        job_id=out.job_id,
        status=str(out.status),
        source=str(out.source),
        candidates_written=out.candidates_written,
        chart_points_written=out.chart_points_written,
    )


@router.get("/health", response_model=AdminOperationalHealthResponseSchema)
async def get_operational_health(
    request: Request,
    ctx: Annotated[AuthContext, Depends(require_policy("GET", "/v1/admin/health"))],
    service: Annotated[AdminService, Depends(_get_service)],
) -> AdminOperationalHealthResponseSchema:
    """Return admin-only request, failure, auth-failure, job-duration, and quarantine counters."""
    del ctx
    metrics: HealthMetrics | None = getattr(request.app.state, "health_metrics", None)
    res = service.get_operational_health(health_metrics=metrics)
    return AdminOperationalHealthResponseSchema(
        requests=res.requests,
        failures=res.failures,
        auth_failures=res.auth_failures,
        job_durations=AdminJobDurationsSchema(
            count=res.job_durations.count,
            total_ms=res.job_durations.total_ms,
            avg_ms=res.job_durations.avg_ms,
            max_ms=res.job_durations.max_ms,
            last_ms=res.job_durations.last_ms,
        ),
        quarantine_rate=AdminQuarantineRateSchema(
            overall_rate=res.quarantine_rate.overall_rate,
            latest_rate=res.quarantine_rate.latest_rate,
            total_rows_in=res.quarantine_rate.total_rows_in,
            total_rows_quarantined=res.quarantine_rate.total_rows_quarantined,
            ingest_runs_count=res.quarantine_rate.ingest_runs_count,
        ),
    )


@router.get("/jobs", response_model=AdminJobListResponseSchema)
async def list_jobs(
    ctx: Annotated[AuthContext, Depends(require_policy("GET", "/v1/admin/jobs"))],
    service: Annotated[AdminService, Depends(_get_service)],
    limit: PaginationLimit = 50,
    offset: PaginationOffset = 0,
) -> AdminJobListResponseSchema:
    """List operational detection job runs and their checkpoint progress."""
    del ctx
    rows = service.list_jobs(limit=limit, offset=offset)
    return AdminJobListResponseSchema(
        limit=limit,
        offset=offset,
        items=[
            AdminJobItemSchema(
                job_id=j.job_id,
                job_type=j.job_type,
                idempotency_key=j.idempotency_key,
                status=str(j.status),
                checkpoint=dict(j.checkpoint),
                error_message=j.error_message,
                source=str(j.source),
                started_at=j.started_at,
                updated_at=j.updated_at,
                finished_at=j.finished_at,
            )
            for j in rows
        ],
    )


@router.get("/jobs/{job_id}", response_model=AdminJobItemSchema)
async def get_job_detail(
    job_id: Annotated[str, Path(min_length=4, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")],
    ctx: Annotated[AuthContext, Depends(require_policy("GET", "/v1/admin/jobs/{job_id}"))],
    service: Annotated[AdminService, Depends(_get_service)],
) -> AdminJobItemSchema:
    """Inspect a single persisted operational job run by ID."""
    del ctx
    job = service.get_job(job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Job '{job_id}' not found."
        )
    return AdminJobItemSchema(
        job_id=job.job_id,
        job_type=job.job_type,
        idempotency_key=job.idempotency_key,
        status=str(job.status),
        checkpoint=dict(job.checkpoint),
        error_message=job.error_message,
        source=str(job.source),
        started_at=job.started_at,
        updated_at=job.updated_at,
        finished_at=job.finished_at,
    )
