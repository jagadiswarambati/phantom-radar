"""Shared strict Pydantic v2 schemas, pagination limits, and uniform error model."""

from __future__ import annotations

from pathlib import Path
from typing import Annotated

from fastapi import Query, Request
from pydantic import BaseModel, ConfigDict, Field

from app.settings import resolve_repo_path

SafeIdStr = Annotated[
    str,
    Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$"),
]
PaginationLimit = Annotated[int, Query(ge=1, le=200)]
PaginationOffset = Annotated[int, Query(ge=0, le=100_000)]


class ApiErrorFieldSchema(BaseModel):
    """Structured validation issue field inside `ApiErrorResponseSchema`."""

    model_config = ConfigDict(extra="forbid")

    field: str
    message: str
    type: str


class ApiErrorResponseSchema(BaseModel):
    """Uniform API error payload returned for all 4xx/5xx error responses."""

    model_config = ConfigDict(extra="forbid")

    detail: str
    code: str
    errors: list[ApiErrorFieldSchema] | None = None


def get_reports_dir_from_app(request: Request) -> Path:
    """Resolve `reports/` directory override from `app.state` or repository default."""
    configured: Path | None = getattr(request.app.state, "reports_dir", None)
    return configured if configured is not None else resolve_repo_path("./reports")


def get_samples_dir_from_app(request: Request) -> Path:
    """Resolve `data/samples/` directory override from `app.state` or repository default."""
    configured: Path | None = getattr(request.app.state, "samples_dir", None)
    return configured if configured is not None else resolve_repo_path("./data/samples")


def get_parquet_dir_from_app(request: Request) -> Path:
    """Resolve `data/parquet/` directory override from `app.state` or repository default."""
    configured: Path | None = getattr(request.app.state, "parquet_dir", None)
    return configured if configured is not None else resolve_repo_path("./data/parquet")


def get_raw_store_dir_from_app(request: Request) -> Path:
    """Resolve `data/raw_store/` directory override from `app.state` or repository default."""
    configured: Path | None = getattr(request.app.state, "raw_store_dir", None)
    return configured if configured is not None else resolve_repo_path("./data/raw_store")
