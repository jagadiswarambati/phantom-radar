"""Readiness probe service checking database connectivity without exposing data."""

from __future__ import annotations

from sqlalchemy.orm import Session, sessionmaker

from app.repositories.sqlite import SQLAlchemySystemMetadataRepository


def check_database_ready(session_factory: sessionmaker[Session] | None) -> bool:
    """Return True iff the database responds cleanly to a minimal readiness probe."""
    if session_factory is None:
        return False
    repo = SQLAlchemySystemMetadataRepository(session_factory)
    try:
        return repo.ping()
    except Exception:
        return False
