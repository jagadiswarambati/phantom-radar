"""STUB authentication dependency for the Prompt 4B walking skeleton.

STUB(Prompt 4B): Fixed dev user scope. Replaced by real Argon2id + server-side
session & deny-by-default policy dependencies in Prompt 11.
"""

from __future__ import annotations

from fastapi import Request
from sqlalchemy.orm import Session, sessionmaker

from app.domain.scope import Role, Scope
from app.repositories.sqlite import SQLAlchemySystemMetadataRepository, create_session_factory
from app.settings import get_settings


def get_session_factory_from_app(request: Request) -> sessionmaker[Session]:
    """Retrieve the configured SQLAlchemy sessionmaker from FastAPI app state."""
    factory: sessionmaker[Session] | None = getattr(request.app.state, "session_factory", None)
    if factory is None:
        settings = get_settings()
        factory = create_session_factory(settings.database_url)
        request.app.state.session_factory = factory
    return factory


def get_stub_scope(request: Request) -> Scope:
    """Return a fixed dev-user Scope for Prompt 4B only (STUB, replaced in Prompt 11)."""
    factory = get_session_factory_from_app(request)
    meta_repo = SQLAlchemySystemMetadataRepository(factory)
    store_ids = frozenset(meta_repo.list_all_store_ids())
    return Scope(
        user_id="dev-stub-user",
        role=Role.STORE_MANAGER,
        allowed_store_ids=store_ids,
    )
