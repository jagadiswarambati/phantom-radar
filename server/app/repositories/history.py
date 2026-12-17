"""Raw Parquet history reader interface (DuckDB-backed in Prompt 4)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Protocol

from app.domain.scope import Scope


@dataclass(frozen=True)
class HistoryObservation:
    """One canonical historical observation row from Parquet."""

    obs_date: date
    store_id: str
    sku_id: str
    units_sold: float | None
    on_hand: float | None
    on_promo: bool
    source: str


class HistoryReader(Protocol):
    """Read-only interface for querying canonical Parquet history via DuckDB."""

    def read_store_history(
        self,
        scope: Scope,
        *,
        store_id: str,
        start_date: date | None = None,
        end_date: date | None = None,
    ) -> list[HistoryObservation]: ...


class DuckDBHistoryReader:
    """DuckDB Parquet reader stub (full implementation added in Prompt 4)."""

    def __init__(self, parquet_dir: Path) -> None:
        self._parquet_dir = parquet_dir

    def read_store_history(
        self,
        scope: Scope,
        *,
        store_id: str,
        start_date: date | None = None,
        end_date: date | None = None,
    ) -> list[HistoryObservation]:
        """Read historical store observations from Parquet (not implemented until Prompt 4)."""
        raise NotImplementedError("DuckDBHistoryReader is implemented in Prompt 4.")
