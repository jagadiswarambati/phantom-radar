"""Service layer for reading and interactively recalculating rupee impact."""

from __future__ import annotations

from dataclasses import asdict
from pathlib import Path
from typing import Any

from engine.config import EngineConfig
from engine.impact import (
    ImpactAssumptions,
    ImpactDataInputs,
    evaluate_scope_impact,
)

from app.repositories.reports import ReportArtifactMissingError, ReportRepository


class ImpactArtifactMissingError(FileNotFoundError):
    """Raised when `reports/impact.json` is unavailable."""


class ImpactService:
    """Loads verified baseline impact summaries and evaluates assumption overrides."""

    def __init__(self, reports_dir: Path) -> None:
        self._reports = ReportRepository(reports_dir)

    def get_report(self) -> dict[str, Any]:
        """Return precomputed `reports/impact.json` payload."""
        try:
            artifact = self._reports.load_impact_report()
        except ReportArtifactMissingError as exc:
            raise ImpactArtifactMissingError(str(exc)) from exc
        return dict(artifact.payload)

    def recalculate(
        self,
        *,
        scope_mode: str = "chain",
        checks_per_store_per_year: float | None = None,
        minutes_per_check: float | None = None,
        wage_per_hour_inr: float | None = None,
        substitution_rate: float | None = None,
        recovery_rate: float | None = None,
        store_similarity_scale: float | None = None,
    ) -> dict[str, Any]:
        """Recompute annual INR arithmetic purely from base DATA inputs and ASSUMPTION overrides."""
        base_report = self.get_report()
        tagged = {str(item["name"]): item for item in base_report.get("tagged_inputs", [])}

        def _val(name: str, fallback: float) -> float:
            raw = tagged.get(name)
            return float(raw["value"]) if raw is not None else fallback

        dev_sum = base_report.get("dev_stores_summary", {})
        data_inputs = ImpactDataInputs(
            positive_episode_starts_per_store_year=_val(
                "positive_episode_starts_per_store_year", 842.0
            ),
            usual_daily_units=float(
                dev_sum.get("daily_units_per_episode", _val("usual_daily_units", 2.1))
            ),
            unit_margin_inr=float(dev_sum.get("unit_margin_inr", _val("unit_margin_inr", 16.33))),
            days_without_detection=_val("days_without_detection", 20.51),
            days_to_first_flag=_val("days_to_first_flag", 5.62),
            precision_at_20=_val("precision_at_20", 0.5064),
            flags_per_caught_episode=_val("flags_per_caught_episode", 14.43),
            dev_labelled_stores=int(_val("dev_labelled_stores", 13)),
            total_chain_stores=int(_val("total_chain_stores", 25)),
        )

        cfg = EngineConfig()
        base_assumptions = ImpactAssumptions.from_config(cfg)
        assumptions = ImpactAssumptions(
            checks_per_store_per_year=(
                float(checks_per_store_per_year)
                if checks_per_store_per_year is not None
                else _val("checks_per_store_per_year", base_assumptions.checks_per_store_per_year)
            ),
            minutes_per_check=(
                float(minutes_per_check)
                if minutes_per_check is not None
                else _val("minutes_per_check", base_assumptions.minutes_per_check)
            ),
            wage_per_hour_inr=(
                float(wage_per_hour_inr)
                if wage_per_hour_inr is not None
                else _val("wage_per_hour_inr", base_assumptions.wage_per_hour_inr)
            ),
            substitution_rate=(
                float(substitution_rate)
                if substitution_rate is not None
                else _val("substitution_rate", base_assumptions.substitution_rate)
            ),
            recovery_rate=(
                float(recovery_rate)
                if recovery_rate is not None
                else _val("recovery_rate", base_assumptions.recovery_rate)
            ),
            store_similarity_scale=(
                float(store_similarity_scale)
                if store_similarity_scale is not None
                else _val("store_similarity_scale", base_assumptions.store_similarity_scale)
            ),
            checks_band=base_assumptions.checks_band,
            minutes_band=base_assumptions.minutes_band,
            wage_band=base_assumptions.wage_band,
            substitution_band=base_assumptions.substitution_band,
            recovery_band=base_assumptions.recovery_band,
            store_similarity_band=base_assumptions.store_similarity_band,
        )
        use_chain = scope_mode == "chain"
        summary = evaluate_scope_impact(
            data_inputs,
            assumptions,
            n_stores=(
                data_inputs.total_chain_stores if use_chain else data_inputs.dev_labelled_stores
            ),
            apply_similarity_scale=use_chain,
            scope_label=(
                f"{data_inputs.total_chain_stores} stores (chain-scaled, ASSUMPTION)"
                if use_chain
                else f"{data_inputs.dev_labelled_stores} dev stores (measured)"
            ),
        )
        return {
            "scope_mode": "chain" if use_chain else "dev",
            "summary": asdict(summary),
            "assumptions": {
                "checks_per_store_per_year": assumptions.checks_per_store_per_year,
                "minutes_per_check": assumptions.minutes_per_check,
                "wage_per_hour_inr": assumptions.wage_per_hour_inr,
                "substitution_rate": assumptions.substitution_rate,
                "recovery_rate": assumptions.recovery_rate,
                "store_similarity_scale": assumptions.store_similarity_scale,
            },
        }
