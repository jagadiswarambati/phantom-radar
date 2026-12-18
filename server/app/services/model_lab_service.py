"""Service layer for model-lab validation, backtest, and as-of provenance summaries."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.repositories.reports import ReportRepository


@dataclass(frozen=True)
class ModelLabSummaryResult:
    """Allow-listed benchmark, CV, as-of check, and dev score summary."""

    dev_score: dict[str, Any] | None
    learned_validation: dict[str, Any] | None
    latest_backtest: dict[str, Any] | None
    asof_check: dict[str, Any] | None


class ModelLabService:
    """Reads non-secret evaluation artifacts cleanly via `ReportRepository`."""

    def __init__(self, reports_dir: Path) -> None:
        self._reports = ReportRepository(reports_dir)

    def get_summary(self) -> ModelLabSummaryResult:
        """Load available validation, dev-score, backtest, and as-of artifacts."""
        dev_art = self._reports.load_optional("r1_dev_score.json")
        val_art = self._reports.load_optional("learned_ranker_validation.json")
        bt_art = self._reports.load_latest_backtest()
        asof_art = self._reports.load_optional("asof_check.json")

        latest_bt: dict[str, Any] | None = None
        if bt_art is not None:
            p = bt_art.payload
            latest_bt = {
                "artifact_name": bt_art.artifact_name,
                "dataset_name": p.get("dataset_name"),
                "generated_at_utc": p.get("generated_at_utc"),
                "official_eval_verified": p.get("official_eval_verified"),
                "baselines": list(p.get("baselines", []))[:10],
                "ablations": list(p.get("ablations", []))[:20],
                "detectability_coverage": p.get("detectability_coverage"),
            }

        return ModelLabSummaryResult(
            dev_score=dict(dev_art.payload) if dev_art is not None else None,
            learned_validation=dict(val_art.payload) if val_art is not None else None,
            latest_backtest=latest_bt,
            asof_check=dict(asof_art.payload) if asof_art is not None else None,
        )
