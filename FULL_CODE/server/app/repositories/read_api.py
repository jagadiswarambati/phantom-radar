"""File-backed read-only repository for stores, prediction lists, series, and evidence."""

from __future__ import annotations

import csv
import json
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import duckdb

from app.domain.scope import Scope
from app.repositories.base import ScopeError


class MissingArtifactError(FileNotFoundError):
    """Raised when a configured predictions, parquet, or evidence file does not exist."""


@dataclass(frozen=True)
class FileReadConfig:
    """Filesystem locations for raw data, predictions, and evaluation evidence."""

    raw_data_dir: Path
    predictions_dev_path: Path
    predictions_test_path: Path
    evidence_score_path: Path


@dataclass(frozen=True)
class StoreMasterRow:
    """Normalized row from `store_master.csv` or `stores_sample.csv`."""

    store_id: str
    name: str
    store_format: str
    region: str
    city: str | None
    state: str | None
    label_split: str | None
    source: str


@dataclass(frozen=True)
class SkuMetaRow:
    """Normalized row from `sku_master.csv` or `skus_sample.csv`."""

    sku_id: str
    sku_name: str
    category: str | None


@dataclass(frozen=True)
class ReadListItem:
    """One ranked prediction row enriched with master metadata and dev-only label."""

    rank: int
    sku_id: str
    sku_name: str
    category: str | None
    predicted_type: str
    confidence: float
    reason: str
    known_label: str | None


@dataclass(frozen=True)
class ReadListResult:
    """Daily ranked list result for one store and date."""

    store_id: str
    target_date: date
    label_split: str | None
    items: tuple[ReadListItem, ...]


@dataclass(frozen=True)
class SeriesPoint:
    """One daily observation row in a SKU-store time series."""

    obs_date: date
    units_sold: float | None
    on_hand_eod: float | None
    on_promo: bool


@dataclass(frozen=True)
class SkuSeriesResult:
    """Causal history series plus pre-silent 28-day demand baseline."""

    store_id: str
    sku_id: str
    end_date: date
    usual_rate_28d: float | None
    silent_run_days: int
    rows: tuple[SeriesPoint, ...]


@dataclass(frozen=True)
class EvidenceResult:
    """Parsed evaluation score artifact with file timestamp."""

    file_date: datetime
    report: dict[str, Any]


def _pick_existing_file(base_dir: Path, *candidates: str) -> Path | None:
    for rel in candidates:
        p = base_dir / rel
        if p.is_file():
            return p
    return None


def _require_scope_store(scope: Scope, store_id: str) -> None:
    if not scope.allows_store(store_id):
        raise ScopeError(f"Caller scope does not grant access to store '{store_id}'.")


class FileReadRepository:
    """Read-only repository querying R1 files and Parquet via parameterized DuckDB."""

    def __init__(self, config: FileReadConfig) -> None:
        self._cfg = config

    def load_all_stores(self) -> list[StoreMasterRow]:
        """Load store catalog from `store_master.csv` (or `stores_sample.csv`)."""
        store_path = _pick_existing_file(
            self._cfg.raw_data_dir, "store_master.csv", "stores_sample.csv"
        )
        if store_path is None:
            return []
        source_kind = "synthetic" if store_path.name == "stores_sample.csv" else "real"
        rows: list[StoreMasterRow] = []
        with store_path.open("r", encoding="utf-8", newline="") as handle:
            for row in csv.DictReader(handle):
                sid = str(row.get("store_id", "")).strip()
                if not sid:
                    continue
                name = str(row.get("store_name") or row.get("name") or sid).strip()
                fmt = str(row.get("format") or row.get("store_format") or "Market").strip()
                region = str(row.get("region") or "Unknown").strip()
                city_raw = row.get("city")
                state_raw = row.get("state")
                split_raw = row.get("label_split")
                src_raw = row.get("source")
                rows.append(
                    StoreMasterRow(
                        store_id=sid,
                        name=name,
                        store_format=fmt,
                        region=region,
                        city=str(city_raw).strip() if city_raw and str(city_raw).strip() else None,
                        state=(
                            str(state_raw).strip() if state_raw and str(state_raw).strip() else None
                        ),
                        label_split=(
                            str(split_raw).strip() if split_raw and str(split_raw).strip() else None
                        ),
                        source=str(src_raw).strip() if src_raw else source_kind,
                    )
                )
        rows.sort(key=lambda r: r.store_id)
        return rows

    def list_stores(self, scope: Scope) -> list[StoreMasterRow]:
        """Return store metadata filtered strictly to `scope.allowed_store_ids`."""
        return [s for s in self.load_all_stores() if scope.allows_store(s.store_id)]

    def _prediction_files(self) -> list[Path]:
        files = [
            p
            for p in (self._cfg.predictions_dev_path, self._cfg.predictions_test_path)
            if p.is_file()
        ]
        if not files:
            raise MissingArtifactError(
                "Prediction files not found. Run `make submit` first to generate predictions."
            )
        return files

    def list_dates(self, scope: Scope, *, store_id: str) -> list[date]:
        """List sorted dates with predictions available for `store_id` within `scope`."""
        _require_scope_store(scope, store_id)
        files = self._prediction_files()
        found: set[date] = set()
        for pred_path in files:
            with pred_path.open("r", encoding="utf-8", newline="") as handle:
                for row in csv.DictReader(handle):
                    if str(row.get("store_id", "")).strip() != store_id:
                        continue
                    raw_d = str(row.get("date", "")).strip()
                    if raw_d:
                        found.add(date.fromisoformat(raw_d))
        return sorted(found, reverse=True)

    def _load_sku_map(self) -> dict[str, SkuMetaRow]:
        sku_path = _pick_existing_file(self._cfg.raw_data_dir, "sku_master.csv", "skus_sample.csv")
        if sku_path is None:
            return {}
        out: dict[str, SkuMetaRow] = {}
        with sku_path.open("r", encoding="utf-8", newline="") as handle:
            for row in csv.DictReader(handle):
                kid = str(row.get("sku_id", "")).strip()
                if not kid:
                    continue
                name = str(row.get("sku_name") or row.get("name") or kid).strip()
                cat = str(row.get("category") or "").strip() or None
                out[kid] = SkuMetaRow(sku_id=kid, sku_name=name, category=cat)
        return out

    def _load_dev_truth_map(
        self, *, store_id: str, target_date: date
    ) -> tuple[bool, dict[str, str]]:
        truth_path = _pick_existing_file(
            self._cfg.raw_data_dir, "dev_truth.csv", "truth_sample.csv"
        )
        if truth_path is None:
            return False, {}
        has_window_rows = False
        labels: dict[str, str] = {}
        min_d: date | None = None
        max_d: date | None = None
        with truth_path.open("r", encoding="utf-8", newline="") as handle:
            for row in csv.DictReader(handle):
                raw_d = str(row.get("date", "")).strip()
                if not raw_d:
                    continue
                d_val = date.fromisoformat(raw_d)
                min_d = d_val if min_d is None or d_val < min_d else min_d
                max_d = d_val if max_d is None or d_val > max_d else max_d
                if str(row.get("store_id", "")).strip() == store_id and d_val == target_date:
                    has_window_rows = True
                    kid = str(row.get("sku_id", "")).strip()
                    lbl = str(row.get("label_type", "")).strip()
                    if kid and lbl:
                        labels[kid] = lbl
        in_dev_window = min_d is not None and max_d is not None and min_d <= target_date <= max_d
        return (has_window_rows or in_dev_window), labels

    def get_daily_list(
        self,
        scope: Scope,
        *,
        store_id: str,
        target_date: date,
    ) -> ReadListResult:
        """Read up to 20 ranked predictions for `(store_id, target_date)` within `scope`."""
        _require_scope_store(scope, store_id)
        files = self._prediction_files()
        store_meta = {s.store_id: s for s in self.load_all_stores()}.get(store_id)
        label_split = store_meta.label_split if store_meta is not None else None
        sku_map = self._load_sku_map()

        date_str = target_date.isoformat()
        matched: list[dict[str, str]] = []
        # Prefer dev predictions for dev dates if both files contain rows for the store.
        for pred_path in files:
            rows_here: list[dict[str, str]] = []
            with pred_path.open("r", encoding="utf-8", newline="") as handle:
                for row in csv.DictReader(handle):
                    if (
                        str(row.get("store_id", "")).strip() == store_id
                        and str(row.get("date", "")).strip() == date_str
                    ):
                        rows_here.append(dict(row))
            if rows_here:
                matched = rows_here
                break

        matched.sort(key=lambda r: int(r.get("rank", "9999")))
        matched = matched[:20]

        dev_labels_active = False
        truth_labels: dict[str, str] = {}
        # Never load or show labels for test_hidden or non-dev_labelled stores.
        if label_split == "dev_labelled":
            dev_labels_active, truth_labels = self._load_dev_truth_map(
                store_id=store_id, target_date=target_date
            )

        items: list[ReadListItem] = []
        for idx, row in enumerate(matched, start=1):
            kid = str(row.get("sku_id", "")).strip()
            s_meta = sku_map.get(kid)
            known_label: str | None = None
            if dev_labels_active:
                known_label = truth_labels.get(kid, "negative")
            items.append(
                ReadListItem(
                    rank=int(row.get("rank") or idx),
                    sku_id=kid,
                    sku_name=s_meta.sku_name if s_meta is not None else kid,
                    category=s_meta.category if s_meta is not None else None,
                    predicted_type=str(row.get("predicted_type", "")).strip(),
                    confidence=float(row.get("confidence", "0") or 0.0),
                    reason=str(row.get("reason", "")).strip(),
                    known_label=known_label,
                )
            )

        return ReadListResult(
            store_id=store_id,
            target_date=target_date,
            label_split=label_split,
            items=tuple(items),
        )

    def _observation_source(self) -> tuple[Path, str]:
        pq_path = self._cfg.raw_data_dir / "daily_sales_inventory.parquet"
        if pq_path.is_file():
            return pq_path, "parquet"
        csv_path = self._cfg.raw_data_dir / "observations_sample.csv"
        if csv_path.is_file():
            return csv_path, "csv"
        raise MissingArtifactError(
            "Observation dataset not found. Place R1 data in RAW_DATA_DIR or use data/samples."
        )

    def get_sku_series(
        self,
        scope: Scope,
        *,
        store_id: str,
        sku_id: str,
        end_date: date,
        days: int = 60,
    ) -> SkuSeriesResult:
        """Query strictly causal history (`< end_date`, i.e. `<= D - 1`) via DuckDB."""
        _require_scope_store(scope, store_id)
        obs_path, obs_kind = self._observation_source()
        history_limit = max(days + 120, 180)
        con = duckdb.connect(":memory:")
        try:
            parquet_sql = (
                "SELECT CAST(date AS DATE) AS obs_date, "
                "CAST(units_sold AS DOUBLE) AS units_sold, "
                "CAST(on_hand_eod AS DOUBLE) AS on_hand_eod, "
                "COALESCE(CAST(on_promo AS BOOLEAN), FALSE) AS on_promo "
                "FROM read_parquet(?) "
                "WHERE store_id = ? AND sku_id = ? AND CAST(date AS DATE) < CAST(? AS DATE) "
                "ORDER BY obs_date DESC LIMIT ?"
            )
            csv_sql = (
                "SELECT CAST(date AS DATE) AS obs_date, "
                "CAST(units_sold AS DOUBLE) AS units_sold, "
                "CAST(on_hand_eod AS DOUBLE) AS on_hand_eod, "
                "COALESCE(CAST(on_promo AS BOOLEAN), FALSE) AS on_promo "
                "FROM read_csv_auto(?) "
                "WHERE store_id = ? AND sku_id = ? AND CAST(date AS DATE) < CAST(? AS DATE) "
                "ORDER BY obs_date DESC LIMIT ?"
            )
            sql = parquet_sql if obs_kind == "parquet" else csv_sql
            fetched = con.execute(
                sql,
                [str(obs_path), store_id, sku_id, end_date.isoformat(), history_limit],
            ).fetchall()
        finally:
            con.close()

        fetched.reverse()
        all_points = [
            SeriesPoint(
                obs_date=r[0],
                units_sold=float(r[1]) if r[1] is not None else None,
                on_hand_eod=float(r[2]) if r[2] is not None else None,
                on_promo=bool(r[3]),
            )
            for r in fetched
        ]

        silent_run = 0
        for pt in reversed(all_points):
            if (
                pt.units_sold is not None
                and pt.units_sold == 0.0
                and pt.on_hand_eod is not None
                and pt.on_hand_eod > 0.0
            ):
                silent_run += 1
            else:
                break

        pre_silent = all_points[: len(all_points) - silent_run] if silent_run > 0 else all_points
        valid_prior = [
            float(pt.units_sold)
            for pt in pre_silent
            if pt.units_sold is not None
            and pt.units_sold >= 0.0
            and (pt.on_hand_eod is None or pt.on_hand_eod > 0.0)
        ]
        recent_28 = valid_prior[-28:]
        usual_rate_28d = round(sum(recent_28) / len(recent_28), 3) if recent_28 else None

        visible_rows = tuple(all_points[-days:])
        return SkuSeriesResult(
            store_id=store_id,
            sku_id=sku_id,
            end_date=end_date,
            usual_rate_28d=usual_rate_28d,
            silent_run_days=silent_run,
            rows=visible_rows,
        )

    def get_evidence(self) -> EvidenceResult:
        """Load the evaluation evidence JSON (`r1_dev_score.json`), or raise 404 error."""
        ev_path = self._cfg.evidence_score_path
        if not ev_path.is_file():
            raise MissingArtifactError(
                "Evidence file not found. Run evaluation against dev predictions first."
            )
        mtime = datetime.fromtimestamp(ev_path.stat().st_mtime, tz=UTC)
        payload = json.loads(ev_path.read_text(encoding="utf-8"))
        if not isinstance(payload, dict):
            raise MissingArtifactError("Evidence artifact is malformed.")
        return EvidenceResult(file_date=mtime, report=payload)
