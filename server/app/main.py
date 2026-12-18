"""FastAPI application entrypoint with security middlewares and policy-enforced routers."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session, sessionmaker
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.logging import HealthMetrics, RequestLoggingMiddleware, log_structured_event
from app.repositories.read_api import FileReadConfig
from app.repositories.sqlite import create_session_factory
from app.routers.admin import router as admin_router
from app.routers.analytics import router as analytics_router
from app.routers.auth import router as auth_router
from app.routers.daily_list import router as daily_list_router
from app.routers.datasets import datasets_router, runs_router
from app.routers.impact import router as impact_router
from app.routers.insights import router as insights_router
from app.routers.model_lab import router as model_lab_router
from app.routers.read_api import router as read_api_router
from app.routers.schemas import ApiErrorResponseSchema
from app.routers.verdicts import router as verdicts_router
from app.security.csrf import parse_allowed_origins
from app.security.lockout import LoginLockoutTracker
from app.security.middleware import (
    RequestSizeLimitMiddleware,
    SecurityHeadersMiddleware,
)
from app.security.policy import DenyByDefaultPolicyMiddleware
from app.security.rate_limit import InMemoryRateLimiter
from app.security.sessions import SessionManager
from app.services.health_service import check_database_ready
from app.settings import (
    Settings,
    get_raw_data_dir,
    get_settings,
    resolve_r1_data_dir,
    resolve_repo_path,
)


def _build_read_api_config(settings: Settings | None) -> FileReadConfig:
    if settings is not None:
        raw_root = resolve_repo_path(settings.raw_data_dir)
        resolved_raw = resolve_r1_data_dir(raw_root)
        return FileReadConfig(
            raw_data_dir=resolved_raw if resolved_raw.is_dir() else Path(settings.raw_data_dir),
            predictions_dev_path=resolve_repo_path(settings.predictions_dev_path),
            predictions_test_path=resolve_repo_path(settings.predictions_test_path),
            evidence_score_path=resolve_repo_path(settings.evidence_score_path),
        )
    raw_root = resolve_repo_path(get_raw_data_dir())
    resolved_raw = resolve_r1_data_dir(raw_root)
    return FileReadConfig(
        raw_data_dir=resolved_raw if resolved_raw.is_dir() else Path(get_raw_data_dir()),
        predictions_dev_path=resolve_repo_path("./reports/R1_predictions_dev.csv"),
        predictions_test_path=resolve_repo_path("./submission/R1_predictions.csv"),
        evidence_score_path=resolve_repo_path("./reports/r1_dev_score.json"),
    )


def create_app(
    settings: Settings | None = None,
    *,
    session_factory: sessionmaker[Session] | None = None,
) -> FastAPI:
    """Create the FastAPI application instance.

    Args:
        settings: Optional pre-loaded settings instance for tests; if omitted,
            validated from environment during app lifespan startup.
        session_factory: Optional SQLAlchemy sessionmaker override for integration tests.
    """

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI) -> AsyncIterator[None]:
        if settings is None and session_factory is None:
            loaded = get_settings()
            app_instance.state.session_factory = create_session_factory(loaded.database_url)
            app_instance.state.allowed_origins = parse_allowed_origins(loaded.allowed_origins)
            app_instance.state.session_manager = SessionManager(
                idle_minutes=loaded.session_idle_minutes,
                absolute_hours=loaded.session_absolute_hours,
                cookie_secure=loaded.cookie_secure,
            )
            app_instance.state.read_api_config = _build_read_api_config(loaded)
        yield

    is_prod = settings is not None and settings.app_env == "production"
    application = FastAPI(
        title="Phantom Radar API",
        version="0.1.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None if (settings is None or is_prod) else "/openapi.json",
        lifespan=lifespan,
    )
    if session_factory is not None:
        application.state.session_factory = session_factory
    elif settings is not None:
        application.state.session_factory = create_session_factory(settings.database_url)

    allowed_origins_raw = (
        settings.allowed_origins if settings is not None else "http://localhost:3000"
    )
    idle_minutes = settings.session_idle_minutes if settings is not None else 30
    absolute_hours = settings.session_absolute_hours if settings is not None else 12
    cookie_secure = settings.cookie_secure if settings is not None else False
    max_body_bytes = settings.request_max_body_bytes if settings is not None else 10 * 1024 * 1024
    max_upload_bytes = (
        int(settings.max_upload_mb * 1024 * 1024) if settings is not None else 500 * 1024 * 1024
    )
    force_hsts = cookie_secure or is_prod
    allowed_origins = parse_allowed_origins(allowed_origins_raw)

    application.state.allowed_origins = allowed_origins
    application.state.session_manager = SessionManager(
        idle_minutes=idle_minutes,
        absolute_hours=absolute_hours,
        cookie_secure=cookie_secure,
    )
    application.state.lockout_tracker = LoginLockoutTracker()
    application.state.rate_limiter = InMemoryRateLimiter()
    health_metrics = HealthMetrics()
    application.state.health_metrics = health_metrics
    application.state.read_api_config = _build_read_api_config(settings)
    application.state.reports_dir = resolve_repo_path("./reports")
    parquet_root = resolve_repo_path(
        settings.data_dir if settings is not None else "./data/parquet"
    )
    application.state.parquet_dir = parquet_root
    application.state.uploads_dir = parquet_root / "uploads"
    application.state.max_upload_bytes = max_upload_bytes
    application.state.raw_store_dir = resolve_repo_path("./data/raw_store")
    application.state.samples_dir = resolve_repo_path("./data/samples")

    application.add_middleware(DenyByDefaultPolicyMiddleware)
    application.add_middleware(
        RequestSizeLimitMiddleware,
        max_body_bytes=max_body_bytes,
        max_upload_bytes=max_upload_bytes,
    )
    application.add_middleware(SecurityHeadersMiddleware, force_hsts=force_hsts)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=sorted(allowed_origins),
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Requested-With", "X-CSRF-Token"],
    )
    application.add_middleware(RequestLoggingMiddleware, metrics=health_metrics)

    @application.exception_handler(StarletteHTTPException)
    async def http_exception_handler(
        _request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        """Return explicit allow-listed error payload for HTTP exceptions."""
        payload = ApiErrorResponseSchema(detail=str(exc.detail))
        return JSONResponse(
            status_code=exc.status_code,
            content=payload.model_dump(),
            headers=getattr(exc, "headers", None),
        )

    @application.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        """Return concise validation errors matching `ApiErrorResponseSchema`."""
        summary = "; ".join(
            f"{'.'.join(str(p) for p in err.get('loc', ()))}: {err.get('msg', 'invalid')}"
            for err in exc.errors()
        )
        payload = ApiErrorResponseSchema(
            detail=f"Request validation failed: {summary}"
            if summary
            else "Request validation failed.",
        )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content=payload.model_dump(),
        )

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, _exc: Exception) -> JSONResponse:
        """Return generic 500 response without stack traces or internal file paths."""
        log_structured_event(
            "http.unhandled_exception",
            message=f"Unhandled error ({type(_exc).__name__}).",
            fields={"error_type": type(_exc).__name__},
        )
        payload = ApiErrorResponseSchema(detail="Internal server error.")
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content=payload.model_dump(),
        )

    @application.get("/healthz", status_code=204, response_class=Response)
    async def healthz() -> Response:
        """Liveness probe endpoint returning no payload data."""
        return Response(status_code=204)

    @application.get("/readyz", status_code=204, response_class=Response)
    async def readyz(request: Request) -> Response:
        """Readiness probe verifying database connectivity and returning no payload data."""
        sf: sessionmaker[Session] | None = getattr(request.app.state, "session_factory", None)
        if not check_database_ready(sf):
            return Response(status_code=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response(status_code=204)

    application.include_router(auth_router)
    application.include_router(daily_list_router)
    application.include_router(verdicts_router)
    application.include_router(read_api_router)
    application.include_router(analytics_router)
    application.include_router(impact_router)
    application.include_router(model_lab_router)
    application.include_router(insights_router)
    application.include_router(admin_router)
    application.include_router(datasets_router)
    application.include_router(runs_router)

    return application


app = create_app()
