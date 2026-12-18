"""Thin `/v1/impact` router for baseline report and assumption-override recalculation."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field

from app.domain.scope import Scope
from app.routers.schemas import get_reports_dir_from_app
from app.security.policy import require_scope
from app.services.impact_service import ImpactArtifactMissingError, ImpactService

router = APIRouter(prefix="/v1/impact", tags=["impact"])


class ImpactRecalculateRequestSchema(BaseModel):
    """Strict assumption override payload (`extra='forbid'`)."""

    model_config = ConfigDict(extra="forbid")

    scope_mode: Literal["chain", "dev"] = "chain"
    checks_per_store_per_year: float | None = Field(default=None, ge=0.0, le=50_000.0)
    minutes_per_check: float | None = Field(default=None, ge=0.1, le=60.0)
    wage_per_hour_inr: float | None = Field(default=None, ge=0.0, le=5_000.0)
    substitution_rate: float | None = Field(default=None, ge=0.0, le=1.0)
    recovery_rate: float | None = Field(default=None, ge=0.0, le=1.0)
    store_similarity_scale: float | None = Field(default=None, ge=0.1, le=3.0)


class ImpactReportResponseSchema(BaseModel):
    """Allow-listed baseline impact report payload."""

    model_config = ConfigDict(extra="forbid")

    dataset_name: str
    dataset_sha256: str
    formula: dict[str, Any]
    tagged_inputs: list[dict[str, Any]]
    dev_stores_summary: dict[str, Any]
    chain_scaled_summary: dict[str, Any]
    dev_monte_carlo: dict[str, Any]
    chain_monte_carlo: dict[str, Any]
    sensitivity_table: list[dict[str, Any]]
    benchmark_comparison: list[dict[str, Any]]
    methodology_notes: list[str]


class ImpactRecalculateResponseSchema(BaseModel):
    """Explicitly allow-listed result of recalculating impact with assumption overrides."""

    model_config = ConfigDict(extra="forbid")

    scope_mode: str
    summary: dict[str, Any]
    assumptions: dict[str, float]


def _get_service(request: Request) -> ImpactService:
    return ImpactService(get_reports_dir_from_app(request))


@router.get("", response_model=ImpactReportResponseSchema)
async def get_impact_report(
    scope: Annotated[Scope, Depends(require_scope("GET", "/v1/impact"))],
    service: Annotated[ImpactService, Depends(_get_service)],
) -> ImpactReportResponseSchema:
    """Return measured rupee impact report (`reports/impact.json`)."""
    del scope
    try:
        raw = service.get_report()
    except ImpactArtifactMissingError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return ImpactReportResponseSchema(
        dataset_name=str(raw.get("dataset_name", "")),
        dataset_sha256=str(raw.get("dataset_sha256", "")),
        formula=dict(raw.get("formula", {})),
        tagged_inputs=list(raw.get("tagged_inputs", [])),
        dev_stores_summary=dict(raw.get("dev_stores_summary", {})),
        chain_scaled_summary=dict(raw.get("chain_scaled_summary", {})),
        dev_monte_carlo=dict(raw.get("dev_monte_carlo", {})),
        chain_monte_carlo=dict(raw.get("chain_monte_carlo", {})),
        sensitivity_table=list(raw.get("sensitivity_table", [])),
        benchmark_comparison=list(raw.get("benchmark_comparison", [])),
        methodology_notes=[str(n) for n in raw.get("methodology_notes", [])],
    )


@router.post("/recalculate", response_model=ImpactRecalculateResponseSchema)
async def recalculate_impact(
    payload: ImpactRecalculateRequestSchema,
    scope: Annotated[Scope, Depends(require_scope("POST", "/v1/impact/recalculate"))],
    service: Annotated[ImpactService, Depends(_get_service)],
) -> ImpactRecalculateResponseSchema:
    """Recompute rupee impact deterministically under supplied operational assumptions."""
    del scope
    try:
        res = service.recalculate(
            scope_mode=payload.scope_mode,
            checks_per_store_per_year=payload.checks_per_store_per_year,
            minutes_per_check=payload.minutes_per_check,
            wage_per_hour_inr=payload.wage_per_hour_inr,
            substitution_rate=payload.substitution_rate,
            recovery_rate=payload.recovery_rate,
            store_similarity_scale=payload.store_similarity_scale,
        )
    except ImpactArtifactMissingError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return ImpactRecalculateResponseSchema(
        scope_mode=str(res["scope_mode"]),
        summary=dict(res["summary"]),
        assumptions={str(k): float(v) for k, v in res["assumptions"].items()},
    )
