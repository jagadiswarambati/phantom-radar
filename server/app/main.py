"""FastAPI application entrypoint."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Response
from sqlalchemy.orm import Session, sessionmaker

from app.routers.daily_list import router as daily_list_router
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
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        if settings is None and session_factory is None:
            get_settings()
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

    @application.get("/healthz", status_code=204, response_class=Response)
    async def healthz() -> Response:
        """Liveness probe endpoint returning no payload data."""
        return Response(status_code=204)

    application.include_router(daily_list_router)

    return application


app = create_app()
