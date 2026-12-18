"""Cached read-only analytics aggregations across prediction CSVs and Parquet/CSV sales."""

from __future__ import annotations

import csv
import threading
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path

import duckdb

from app.domain.scope import Scope
from app.repositories.base import ScopeError
from app.repositories.read_api import (
    FileReadConfig,
    FileReadRepository,
    MissingArtifactError,
    SkuMetaRow,
    StoreMasterRow,
)

MAX_ANALYTICS_WINDOW_DAYS = 120


class AnalyticsValidationError(ValueError):
    """Raised when requested analytics dates or parameters are out of valid bounds."""


@dataclass(frozen=True)
class _PredRow:
    pred_date: date
    store_id: str
    sku_id: str
    rank: int
    confidence: float
    predicted_type: str


@dataclass(frozen=True)
class StoreOverviewMetrics:
    """Aggregated analytics metrics for one store across `[date_from, date_to]`."""

    store_id: str
    name: str
    store_format: str
    region: str
    city: str | None
    state: str | None
    label_split: str | None
    flagged_total: int
    phantom: int
    misplaced: int
    delisted: int
    blank: int
    mean_confidence: float
    units_sold_total: float
    flags_per_1000_units: float | None
    dev_hit_rate: float | None


@dataclass(frozen=True)
class AnalyticsOverviewResult:
    """Chain or manager-scoped overview across visible stores."""

    date_from: date
    date_to: date
    available_min_date: date
    available_max_date: date
    stores_with_flags: int
    total_flags: int
    phantom_total: int
    misplaced_total: int
    delisted_total: int
    blank_total: int
    phantom_share: float
    misplaced_share: float
    avg_list_stability: float
    stores: tuple[StoreOverviewMetrics, ...]


@dataclass(frozen=True)
class StoreDailyAnalyticsPoint:
    """Daily sales and flag counts for one store."""

    obs_date: date
    units_sold_total: float
    flagged_total: int
    phantom: int
    misplaced: int
    delisted: int
    blank: int
    list_stability: float | None


@dataclass(frozen=True)
class CategoryFlagSummary:
    """Flagged count breakdown for a SKU category."""

    category: str
    flagged_total: int
    phantom: int
    misplaced: int
    delisted: int


@dataclass(frozen=True)
class PersistentSkuSummary:
    """SKU repeatedly appearing in daily top-20 lists."""

    sku_id: str
    sku_name: str
    category: str | None
    days_listed: int
    mean_confidence: float
    latest_type: str


@dataclass(frozen=True)
class StoreAnalyticsResult:
    """Full analytics drill-down for one store and window."""

    store_id: str
    name: str
    store_format: str
    region: str
    city: str | None
    state: str | None
    label_split: str | None
    date_from: date
    date_to: date
    available_min_date: date
    available_max_date: date
    list_stability: float
    dev_hit_rate: float | None
    daily: tuple[StoreDailyAnalyticsPoint, ...]
    top_categories: tuple[CategoryFlagSummary, ...]
    persistent_skus: tuple[PersistentSkuSummary, ...]


@dataclass(frozen=True)
class ChainMultiStoreSku:
    """SKU flagged in multiple visible stores on a single day."""

    sku_id: str
    sku_name: str
    category: str | None
    store_count: int
    store_ids: tuple[str, ...]
    mean_confidence: float
    hypothesis_label: str


@dataclass(frozen=True)
class GroupTotalsRow:
    """Aggregated counts by store format or region on a single day."""

    group_name: str
    store_count: int
    flagged_total: int
    phantom: int
    misplaced: int
    delisted: int
    units_sold_total: float


@dataclass(frozen=True)
class ChainAnalyticsResult:
    """Chain-level shared SKUs and format/region breakdowns for one date."""

    target_date: date
    available_min_date: date
    available_max_date: date
    multi_store_skus: tuple[ChainMultiStoreSku, ...]
    by_format: tuple[GroupTotalsRow, ...]
    by_region: tuple[GroupTotalsRow, ...]


_CACHE_LOCK = threading.Lock()
_SALES_CACHE: dict[tuple[str, int], dict[tuple[str, date], float]] = {}
_PRED_CACHE: dict[
    tuple[tuple[str, int], ...],
    tuple[date, date, tuple[_PredRow, ...]],
] = {}
_TRUTH_CACHE: dict[tuple[str, int], tuple[date, date, frozenset[tuple[date, str, str]]]] = {}


def _type_bucket(predicted_type: str) -> str:
    norm = predicted_type.strip().lower()
    if norm == "phantom":
        return "phantom"
    if norm == "misplaced":
        return "misplaced"
    if norm == "delisted":
        return "delisted"
    return "blank"


def _compute_daily_stability(skus_by_day: dict[date, set[str]]) -> tuple[dict[date, float], float]:
    """Compute day-over-day overlap fraction `(skus_d & skus_prev) / len(skus_d)`."""
    ordered_days = sorted(skus_by_day.keys())
    per_day: dict[date, float] = {}
    prev_skus: set[str] | None = None
    for d in ordered_days:
        cur_skus = skus_by_day[d]
        if prev_skus is not None and len(cur_skus) > 0:
            per_day[d] = round(len(cur_skus.intersection(prev_skus)) / len(cur_skus), 4)
        prev_skus = cur_skus
    avg = round(sum(per_day.values()) / len(per_day), 4) if per_day else 0.0
    return per_day, avg


class AnalyticsRepository:
    """Read-only cached repository backing `/v1/analytics/*` and snapshot analytics."""

    def __init__(self, config: FileReadConfig) -> None:
        self._cfg = config
        self._file_repo = FileReadRepository(config)

    def _load_store_day_sales(self) -> dict[tuple[str, date], float]:
        pq_path = self._cfg.raw_data_dir / "daily_sales_inventory.parquet"
        csv_path = self._cfg.raw_data_dir / "observations_sample.csv"
        if pq_path.is_file():
            obs_path, is_pq = pq_path, True
        elif csv_path.is_file():
            obs_path, is_pq = csv_path, False
        else:
            raise MissingArtifactError(
                "Observation dataset not found. Place R1 data in RAW_DATA_DIR or data/samples."
            )

        key = (str(obs_path.resolve()), obs_path.stat().st_mtime_ns)
        with _CACHE_LOCK:
            cached = _SALES_CACHE.get(key)
        if cached is not None:
            return cached

        con = duckdb.connect(":memory:")
        try:
            pq_sql = (
                "SELECT store_id, CAST(date AS DATE) AS d, "
                "SUM(CASE WHEN units_sold > 0 THEN CAST(units_sold AS DOUBLE) ELSE 0.0 END) "
                "FROM read_parquet(?) GROUP BY store_id, d"
            )
            csv_sql = (
                "SELECT store_id, CAST(date AS DATE) AS d, "
                "SUM(CASE WHEN units_sold > 0 THEN CAST(units_sold AS DOUBLE) ELSE 0.0 END) "
                "FROM read_csv_auto(?) GROUP BY store_id, d"
            )
            rows = con.execute(pq_sql if is_pq else csv_sql, [str(obs_path)]).fetchall()
        finally:
            con.close()

        agg: dict[tuple[str, date], float] = {(str(r[0]), r[1]): float(r[2] or 0.0) for r in rows}
        with _CACHE_LOCK:
            if len(_SALES_CACHE) >= 8:
                _SALES_CACHE.clear()
            _SALES_CACHE[key] = agg
        return agg

    def _load_predictions(self) -> tuple[date, date, tuple[_PredRow, ...]]:
        files = [
            p
            for p in (self._cfg.predictions_dev_path, self._cfg.predictions_test_path)
            if p.is_file()
        ]
        if not files:
            raise MissingArtifactError(
                "Prediction files not found. Run `make submit` first to generate predictions."
            )
        # Deduplicate paths if dev and test point to the same sample CSV.
        unique_files: list[Path] = []
        seen_paths: set[Path] = set()
        for f in files:
            rf = f.resolve()
            if rf not in seen_paths:
                seen_paths.add(rf)
                unique_files.append(rf)

        cache_key = tuple((str(p), p.stat().st_mtime_ns) for p in unique_files)
        with _CACHE_LOCK:
            cached = _PRED_CACHE.get(cache_key)
        if cached is not None:
            return cached

        by_key: dict[tuple[date, str, str], _PredRow] = {}
        min_d: date | None = None
        max_d: date | None = None
        for p in unique_files:
            with p.open("r", encoding="utf-8", newline="") as handle:
                for row in csv.DictReader(handle):
                    raw_d = str(row.get("date", "")).strip()
                    sid = str(row.get("store_id", "")).strip()
                    kid = str(row.get("sku_id", "")).strip()
                    if not raw_d or not sid or not kid:
                        continue
                    d_val = date.fromisoformat(raw_d)
                    min_d = d_val if min_d is None or d_val < min_d else min_d
                    max_d = d_val if max_d is None or d_val > max_d else max_d
                    key = (d_val, sid, kid)
                    if key in by_key:
                        continue
                    by_key[key] = _PredRow(
                        pred_date=d_val,
                        store_id=sid,
                        sku_id=kid,
                        rank=int(row.get("rank") or 9999),
                        confidence=float(row.get("confidence") or 0.0),
                        predicted_type=str(row.get("predicted_type", "")).strip(),
                    )
        if min_d is None or max_d is None:
            raise MissingArtifactError("Prediction files contain zero valid rows.")

        rows_tuple = tuple(by_key.values())
        res = (min_d, max_d, rows_tuple)
        with _CACHE_LOCK:
            if len(_PRED_CACHE) >= 4:
                _PRED_CACHE.clear()
            _PRED_CACHE[cache_key] = res
        return res

    def _load_truth_positives(
        self,
    ) -> tuple[date, date, frozenset[tuple[date, str, str]]] | None:
        truth_path = self._cfg.raw_data_dir / "dev_truth.csv"
        if not truth_path.is_file():
            truth_path = self._cfg.raw_data_dir / "truth_sample.csv"
        if not truth_path.is_file():
            return None

        cache_key = (str(truth_path.resolve()), truth_path.stat().st_mtime_ns)
        with _CACHE_LOCK:
            cached = _TRUTH_CACHE.get(cache_key)
        if cached is not None:
            return cached

        positives: set[tuple[date, str, str]] = set()
        min_d: date | None = None
        max_d: date | None = None
        with truth_path.open("r", encoding="utf-8", newline="") as handle:
            for row in csv.DictReader(handle):
                raw_d = str(row.get("date", "")).strip()
                sid = str(row.get("store_id", "")).strip()
                kid = str(row.get("sku_id", "")).strip()
                lbl = str(row.get("label_type", "")).strip().lower()
                if not raw_d or not sid or not kid:
                    continue
                d_val = date.fromisoformat(raw_d)
                min_d = d_val if min_d is None or d_val < min_d else min_d
                max_d = d_val if max_d is None or d_val > max_d else max_d
                if lbl in {"phantom", "misplaced"}:
                    positives.add((d_val, sid, kid))
        if min_d is None or max_d is None:
            return None
        payload = (min_d, max_d, frozenset(positives))
        with _CACHE_LOCK:
            if len(_TRUTH_CACHE) >= 4:
                _TRUTH_CACHE.clear()
            _TRUTH_CACHE[cache_key] = payload
        return payload

    def _load_sku_map(self) -> dict[str, SkuMetaRow]:
        sku_path = self._cfg.raw_data_dir / "sku_master.csv"
        if not sku_path.is_file():
            sku_path = self._cfg.raw_data_dir / "skus_sample.csv"
        if not sku_path.is_file():
            return {}
        out: dict[str, SkuMetaRow] = {}
        with sku_path.open("r", encoding="utf-8", newline="") as handle:
            for row in csv.DictReader(handle):
                kid = str(row.get("sku_id", "")).strip()
                if not kid:
                    continue
                out[kid] = SkuMetaRow(
                    sku_id=kid,
                    sku_name=str(row.get("sku_name") or row.get("name") or kid).strip(),
                    category=str(row.get("category") or "").strip() or None,
                )
        return out

    @staticmethod
    def _resolve_window(
        *,
        date_from: date | None,
        date_to: date | None,
        min_avail: date,
        max_avail: date,
    ) -> tuple[date, date]:
        eff_to = date_to if date_to is not None else max_avail
        eff_from = (
            date_from if date_from is not None else max(min_avail, eff_to - timedelta(days=13))
        )
        if eff_from > eff_to:
            raise AnalyticsValidationError("date_from must be on or before date_to.")
        if (eff_to - eff_from).days + 1 > MAX_ANALYTICS_WINDOW_DAYS:
            raise AnalyticsValidationError(
                f"Analytics date range exceeds maximum {MAX_ANALYTICS_WINDOW_DAYS} days."
            )
        if eff_from < min_avail or eff_to > max_avail:
            raise AnalyticsValidationError(
                f"Requested dates [{eff_from}, {eff_to}] fall outside available range "
                f"[{min_avail}, {max_avail}]."
            )
        return eff_from, eff_to

    def get_overview(
        self,
        scope: Scope,
        *,
        date_from: date | None = None,
        date_to: date | None = None,
    ) -> AnalyticsOverviewResult:
        """Compute per-store & headline overview across `[date_from, date_to]` within `scope`."""
        min_avail, max_avail, pred_rows = self._load_predictions()
        eff_from, eff_to = self._resolve_window(
            date_from=date_from,
            date_to=date_to,
            min_avail=min_avail,
            max_avail=max_avail,
        )
        sales_by_sd = self._load_store_day_sales()
        truth_info = self._load_truth_positives()

        visible_stores: list[StoreMasterRow] = self._file_repo.list_stores(scope)
        store_map = {s.store_id: s for s in visible_stores}

        preds_by_store: dict[str, list[_PredRow]] = defaultdict(list)
        skus_by_store_day: dict[str, dict[date, set[str]]] = defaultdict(lambda: defaultdict(set))
        for r in pred_rows:
            if r.pred_date < eff_from or r.pred_date > eff_to:
                continue
            if r.store_id not in store_map:
                continue
            preds_by_store[r.store_id].append(r)
            skus_by_store_day[r.store_id][r.pred_date].add(r.sku_id)

        store_metrics: list[StoreOverviewMetrics] = []
        stability_values: list[float] = []
        phantom_total = 0
        misplaced_total = 0
        delisted_total = 0
        blank_total = 0
        stores_with_flags = 0

        for s in visible_stores:
            rows_s = preds_by_store.get(s.store_id, [])
            counts: Counter[str] = Counter(_type_bucket(r.predicted_type) for r in rows_s)
            flagged = len(rows_s)
            if flagged > 0:
                stores_with_flags += 1
            phantom = counts["phantom"]
            misplaced = counts["misplaced"]
            delisted = counts["delisted"]
            blank = counts["blank"]
            phantom_total += phantom
            misplaced_total += misplaced
            delisted_total += delisted
            blank_total += blank

            mean_conf = (
                round(sum(r.confidence for r in rows_s) / flagged, 4) if flagged > 0 else 0.0
            )
            units_total = 0.0
            cur = eff_from
            while cur <= eff_to:
                units_total += sales_by_sd.get((s.store_id, cur), 0.0)
                cur += timedelta(days=1)
            units_total = round(units_total, 2)
            flags_per_1k = round((flagged / units_total) * 1000.0, 3) if units_total > 0.0 else None

            _, avg_stab = _compute_daily_stability(skus_by_store_day.get(s.store_id, {}))
            if len(skus_by_store_day.get(s.store_id, {})) >= 2:
                stability_values.append(avg_stab)

            dev_hit_rate: float | None = None
            if s.label_split == "dev_labelled" and truth_info is not None:
                t_min, t_max, positives = truth_info
                eval_rows = [r for r in rows_s if t_min <= r.pred_date <= t_max]
                if eval_rows:
                    hits = sum(
                        1 for r in eval_rows if (r.pred_date, r.store_id, r.sku_id) in positives
                    )
                    dev_hit_rate = round(hits / len(eval_rows), 4)

            store_metrics.append(
                StoreOverviewMetrics(
                    store_id=s.store_id,
                    name=s.name,
                    store_format=s.store_format,
                    region=s.region,
                    city=s.city,
                    state=s.state,
                    label_split=s.label_split,
                    flagged_total=flagged,
                    phantom=phantom,
                    misplaced=misplaced,
                    delisted=delisted,
                    blank=blank,
                    mean_confidence=mean_conf,
                    units_sold_total=units_total,
                    flags_per_1000_units=flags_per_1k,
                    dev_hit_rate=dev_hit_rate,
                )
            )

        store_metrics.sort(key=lambda m: (-m.flagged_total, m.store_id))
        total_flags = phantom_total + misplaced_total + delisted_total + blank_total
        avg_stability = (
            round(sum(stability_values) / len(stability_values), 4) if stability_values else 0.0
        )
        return AnalyticsOverviewResult(
            date_from=eff_from,
            date_to=eff_to,
            available_min_date=min_avail,
            available_max_date=max_avail,
            stores_with_flags=stores_with_flags,
            total_flags=total_flags,
            phantom_total=phantom_total,
            misplaced_total=misplaced_total,
            delisted_total=delisted_total,
            blank_total=blank_total,
            phantom_share=round(phantom_total / total_flags, 4) if total_flags > 0 else 0.0,
            misplaced_share=round(misplaced_total / total_flags, 4) if total_flags > 0 else 0.0,
            avg_list_stability=avg_stability,
            stores=tuple(store_metrics),
        )

    def get_store_analytics(
        self,
        scope: Scope,
        *,
        store_id: str,
        date_from: date | None = None,
        date_to: date | None = None,
    ) -> StoreAnalyticsResult:
        """Compute daily series, categories, persistent SKUs, and stability for one store."""
        if not scope.allows_store(store_id):
            raise ScopeError(f"Caller scope does not grant access to store '{store_id}'.")

        store_meta = {s.store_id: s for s in self._file_repo.load_all_stores()}.get(store_id)
        if store_meta is None:
            raise AnalyticsValidationError(f"Unknown store '{store_id}'.")

        min_avail, max_avail, pred_rows = self._load_predictions()
        eff_from, eff_to = self._resolve_window(
            date_from=date_from,
            date_to=date_to,
            min_avail=min_avail,
            max_avail=max_avail,
        )
        sales_by_sd = self._load_store_day_sales()
        sku_map = self._load_sku_map()
        truth_info = self._load_truth_positives()

        store_preds = [
            r for r in pred_rows if r.store_id == store_id and eff_from <= r.pred_date <= eff_to
        ]
        preds_by_day: dict[date, list[_PredRow]] = defaultdict(list)
        skus_by_day: dict[date, set[str]] = defaultdict(set)
        for r in store_preds:
            preds_by_day[r.pred_date].append(r)
            skus_by_day[r.pred_date].add(r.sku_id)

        stab_by_day, avg_stability = _compute_daily_stability(skus_by_day)

        daily_points: list[StoreDailyAnalyticsPoint] = []
        cur = eff_from
        while cur <= eff_to:
            day_rows = preds_by_day.get(cur, [])
            counts: Counter[str] = Counter(_type_bucket(r.predicted_type) for r in day_rows)
            daily_points.append(
                StoreDailyAnalyticsPoint(
                    obs_date=cur,
                    units_sold_total=round(sales_by_sd.get((store_id, cur), 0.0), 2),
                    flagged_total=len(day_rows),
                    phantom=counts["phantom"],
                    misplaced=counts["misplaced"],
                    delisted=counts["delisted"],
                    blank=counts["blank"],
                    list_stability=stab_by_day.get(cur),
                )
            )
            cur += timedelta(days=1)

        cat_counts: dict[str, Counter[str]] = defaultdict(Counter)
        sku_days: dict[str, set[date]] = defaultdict(set)
        sku_confs: dict[str, list[float]] = defaultdict(list)
        sku_latest_type: dict[str, tuple[date, str]] = {}

        for r in store_preds:
            meta = sku_map.get(r.sku_id)
            cat_name = meta.category if meta and meta.category else "Uncategorized"
            cat_counts[cat_name][_type_bucket(r.predicted_type)] += 1
            cat_counts[cat_name]["total"] += 1
            sku_days[r.sku_id].add(r.pred_date)
            sku_confs[r.sku_id].append(r.confidence)
            prev = sku_latest_type.get(r.sku_id)
            if prev is None or r.pred_date >= prev[0]:
                sku_latest_type[r.sku_id] = (r.pred_date, r.predicted_type)

        top_categories = tuple(
            CategoryFlagSummary(
                category=cat_name,
                flagged_total=cnt["total"],
                phantom=cnt["phantom"],
                misplaced=cnt["misplaced"],
                delisted=cnt["delisted"],
            )
            for cat_name, cnt in sorted(
                cat_counts.items(), key=lambda kv: (-kv[1]["total"], kv[0])
            )[:10]
        )

        persistent = sorted(
            (
                PersistentSkuSummary(
                    sku_id=kid,
                    sku_name=sku_map[kid].sku_name if kid in sku_map else kid,
                    category=sku_map[kid].category if kid in sku_map else None,
                    days_listed=len(d_set),
                    mean_confidence=round(sum(sku_confs[kid]) / len(sku_confs[kid]), 4),
                    latest_type=sku_latest_type[kid][1],
                )
                for kid, d_set in sku_days.items()
            ),
            key=lambda x: (-x.days_listed, -x.mean_confidence, x.sku_id),
        )[:15]

        dev_hit_rate: float | None = None
        if store_meta.label_split == "dev_labelled" and truth_info is not None:
            t_min, t_max, positives = truth_info
            eval_rows = [r for r in store_preds if t_min <= r.pred_date <= t_max]
            if eval_rows:
                hits = sum(1 for r in eval_rows if (r.pred_date, r.store_id, r.sku_id) in positives)
                dev_hit_rate = round(hits / len(eval_rows), 4)

        return StoreAnalyticsResult(
            store_id=store_meta.store_id,
            name=store_meta.name,
            store_format=store_meta.store_format,
            region=store_meta.region,
            city=store_meta.city,
            state=store_meta.state,
            label_split=store_meta.label_split,
            date_from=eff_from,
            date_to=eff_to,
            available_min_date=min_avail,
            available_max_date=max_avail,
            list_stability=avg_stability,
            dev_hit_rate=dev_hit_rate,
            daily=tuple(daily_points),
            top_categories=top_categories,
            persistent_skus=tuple(persistent),
        )

    def get_chain_analytics(
        self,
        scope: Scope,
        *,
        target_date: date | None = None,
    ) -> ChainAnalyticsResult:
        """Compute multi-store shared suspect SKUs and format/region rollups within `scope`."""
        min_avail, max_avail, pred_rows = self._load_predictions()
        eff_date = target_date if target_date is not None else max_avail
        if eff_date < min_avail or eff_date > max_avail:
            raise AnalyticsValidationError(
                f"Requested date {eff_date} falls outside available range "
                f"[{min_avail}, {max_avail}]."
            )

        sales_by_sd = self._load_store_day_sales()
        sku_map = self._load_sku_map()
        visible_stores = self._file_repo.list_stores(scope)
        store_map = {s.store_id: s for s in visible_stores}

        day_rows = [r for r in pred_rows if r.pred_date == eff_date and r.store_id in store_map]

        sku_store_hits: dict[str, dict[str, float]] = defaultdict(dict)
        store_type_counts: dict[str, Counter[str]] = defaultdict(Counter)
        for r in day_rows:
            sku_store_hits[r.sku_id][r.store_id] = r.confidence
            store_type_counts[r.store_id][_type_bucket(r.predicted_type)] += 1
            store_type_counts[r.store_id]["total"] += 1

        multi_store = sorted(
            (
                ChainMultiStoreSku(
                    sku_id=kid,
                    sku_name=sku_map[kid].sku_name if kid in sku_map else kid,
                    category=sku_map[kid].category if kid in sku_map else None,
                    store_count=len(hits_by_store),
                    store_ids=tuple(sorted(hits_by_store.keys())),
                    mean_confidence=round(sum(hits_by_store.values()) / len(hits_by_store), 4),
                    hypothesis_label="possible chain-level cause (hypothesis)",
                )
                for kid, hits_by_store in sku_store_hits.items()
                if len(hits_by_store) >= 2
            ),
            key=lambda x: (-x.store_count, -x.mean_confidence, x.sku_id),
        )[:30]

        def _aggregate_group(group_attr: str) -> tuple[GroupTotalsRow, ...]:
            grouped: dict[str, list[StoreMasterRow]] = defaultdict(list)
            for s in visible_stores:
                key = getattr(s, group_attr) or "Unknown"
                grouped[key].append(s)
            rows_out: list[GroupTotalsRow] = []
            for gname, gstores in sorted(grouped.items()):
                tot_flagged = 0
                tot_ph = 0
                tot_mis = 0
                tot_del = 0
                tot_units = 0.0
                for st in gstores:
                    cnt = store_type_counts.get(st.store_id, Counter())
                    tot_flagged += cnt["total"]
                    tot_ph += cnt["phantom"]
                    tot_mis += cnt["misplaced"]
                    tot_del += cnt["delisted"]
                    tot_units += sales_by_sd.get((st.store_id, eff_date), 0.0)
                rows_out.append(
                    GroupTotalsRow(
                        group_name=gname,
                        store_count=len(gstores),
                        flagged_total=tot_flagged,
                        phantom=tot_ph,
                        misplaced=tot_mis,
                        delisted=tot_del,
                        units_sold_total=round(tot_units, 2),
                    )
                )
            rows_out.sort(key=lambda r: (-r.flagged_total, r.group_name))
            return tuple(rows_out)

        return ChainAnalyticsResult(
            target_date=eff_date,
            available_min_date=min_avail,
            available_max_date=max_avail,
            multi_store_skus=tuple(multi_store),
            by_format=_aggregate_group("store_format"),
            by_region=_aggregate_group("region"),
        )


def clear_analytics_caches() -> None:
    """Clear in-memory analytics caches (useful in tests)."""
    with _CACHE_LOCK:
        _SALES_CACHE.clear()
        _PRED_CACHE.clear()
        _TRUTH_CACHE.clear()
