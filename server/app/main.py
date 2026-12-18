"""FastAPI application entrypoint with security middlewares and policy-enforced routers."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Response
from sqlalchemy.orm import Session, sessionmaker

from app.repositories.sqlite import create_session_factory
from app.routers.auth import router as auth_router
from app.routers.daily_list import router as daily_list_router
from app.security.csrf import parse_allowed_origins
from app.security.lockout import LoginLockoutTracker
from app.security.middleware import (
    RequestSizeLimitMiddleware,
    SecurityHeadersMiddleware,
)
from app.security.policy import DenyByDefaultPolicyMiddleware
from app.security.rate_limit import InMemoryRateLimiter
from app.security.sessions import SessionManager
from app.settings import Settings, get_settings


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
        yield

    application = FastAPI(
        title="Phantom Radar API",
        version="0.1.0",
        docs_url=None,
        redoc_url=None,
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
    force_hsts = cookie_secure or (settings is not None and settings.app_env == "production")

    application.state.allowed_origins = parse_allowed_origins(allowed_origins_raw)
    application.state.session_manager = SessionManager(
        idle_minutes=idle_minutes,
        absolute_hours=absolute_hours,
        cookie_secure=cookie_secure,
    )
    application.state.lockout_tracker = LoginLockoutTracker()
    application.state.rate_limiter = InMemoryRateLimiter()

    application.add_middleware(DenyByDefaultPolicyMiddleware)
    application.add_middleware(RequestSizeLimitMiddleware, max_body_bytes=max_body_bytes)
    application.add_middleware(SecurityHeadersMiddleware, force_hsts=force_hsts)

    @application.get("/healthz", status_code=204, response_class=Response)
    async def healthz() -> Response:
        """Liveness probe endpoint returning no payload data."""
        return Response(status_code=204)

    application.include_router(auth_router)
    application.include_router(daily_list_router)

    return application


app = create_app()
