"""Thin `/v1/model-lab` router exposing CV validation, backtest, and as-of summaries."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict

from app.domain.scope import Scope
from app.routers.schemas import get_reports_dir_from_app
from app.security.policy import require_scope
from app.services.model_lab_service import ModelLabService

router = APIRouter(prefix="/v1/model-lab", tags=["model-lab"])


class ModelLabSummaryResponseSchema(BaseModel):
    """Explicitly allow-listed benchmark, CV, backtest, and as-of audit summary."""

    model_config = ConfigDict(extra="forbid")

    dev_score: dict[str, Any] | None
    learned_validation: dict[str, Any] | None
    latest_backtest: dict[str, Any] | None
    asof_check: dict[str, Any] | None


def _get_service(request: Request) -> ModelLabService:
    return ModelLabService(get_reports_dir_from_app(request))


@router.get("/summary", response_model=ModelLabSummaryResponseSchema)
async def get_model_lab_summary(
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/model-lab/summary"))],
    service: Annotated[ModelLabService, Depends(_get_service)],
) -> ModelLabSummaryResponseSchema:
    """Return precomputed model evaluation, backtest, and as-of invariance summaries."""
    del scope
    res = service.get_summary()
    return ModelLabSummaryResponseSchema(
        dev_score=res.dev_score,
        learned_validation=res.learned_validation,
        latest_backtest=res.latest_backtest,
        asof_check=res.asof_check,
    )
