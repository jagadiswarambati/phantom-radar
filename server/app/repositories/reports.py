"""Read-only repository for JSON validation, evaluation, backtest, and impact reports."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any


class ReportArtifactMissingError(FileNotFoundError):
    """Raised when a requested report artifact JSON file does not exist."""


@dataclass(frozen=True)
class LoadedReportArtifact:
    """Parsed JSON report artifact paired with its UTC modification timestamp."""

    artifact_name: str
    updated_at: datetime
    payload: dict[str, Any]


class ReportRepository:
    """Loads precomputed JSON reports from `reports/` without exposing filesystem paths."""

    def __init__(self, reports_dir: Path) -> None:
        self._reports_dir = reports_dir

    def _load_json(self, path: Path, *, label: str) -> LoadedReportArtifact:
        if not path.is_file():
            raise ReportArtifactMissingError(f"Required report '{label}' is not available.")
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise ReportArtifactMissingError(f"Report '{label}' could not be parsed.") from exc
        if not isinstance(raw, dict):
            raise ReportArtifactMissingError(f"Report '{label}' must be a JSON object.")
        stat = path.stat()
        return LoadedReportArtifact(
            artifact_name=label,
            updated_at=datetime.fromtimestamp(stat.st_mtime, tz=UTC),
            payload=raw,
        )

    def load_impact_report(self) -> LoadedReportArtifact:
        """Load `reports/impact.json`."""
        return self._load_json(self._reports_dir / "impact.json", label="impact.json")

    def load_optional(self, filename: str) -> LoadedReportArtifact | None:
        """Load a named report file if present, returning None when absent."""
        path = self._reports_dir / filename
        if not path.is_file():
            return None
        return self._load_json(path, label=filename)

    def load_latest_backtest(self) -> LoadedReportArtifact | None:
        """Load the newest `reports/backtest_*.json` report if present."""
        if not self._reports_dir.is_dir():
            return None
        candidates = sorted(
            self._reports_dir.glob("backtest_*.json"),
            key=lambda p: (p.stat().st_mtime, p.name),
        )
        if not candidates:
            return None
        latest = candidates[-1]
        return self._load_json(latest, label=latest.name)
