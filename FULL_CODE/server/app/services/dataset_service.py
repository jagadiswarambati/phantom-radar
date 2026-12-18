"""Product-path dataset upload, schema validation, pure engine runs, and comparison."""

from __future__ import annotations

import csv
import hashlib
import json
import shutil
import tempfile
import uuid
from collections import defaultdict
from collections.abc import Callable
from dataclasses import asdict
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import duckdb
import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq
from engine.config import EngineConfig
from engine.demand import ChainSignalAccumulator
from engine.evaluation.local_scorer import POSITIVE_TYPES, TruthEvalRow, evaluate_predictions
from engine.pipeline import run_store_pipeline
from engine.systemic import (
    SystemicSignalAccumulator,
    collect_store_morning_systemic_inputs,
)
from numpy.typing import NDArray
from sqlalchemy.orm import Session, sessionmaker

from app.domain.models import (
    DatasetRecord,
    DatasetRunRecord,
    DatasetRunResultItem,
    DatasetRunStatus,
    DatasetStatus,
    JobRun,
    JobStatus,
    SourceKind,
)
from app.domain.scope import Role, Scope
from app.repositories.base import ActiveRunConflictError, ScopeError
from app.repositories.datasets import SQLAlchemyDatasetRepository
from app.repositories.sqlite import SQLAlchemyAuditRepository, SQLAlchemySystemMetadataRepository
from app.security.audit import append_audit_event
from app.services.dataset_upload_stream import ParsedMultipartUpload
from app.services.ingest import (
    QualityGateError,
    SchemaMap,
    UploadSafetyError,
    ingest_file,
    load_schema_map,
)
from app.services.ingest.safety import run_safe_parse_preflight

REQUIRED_OBSERVATION_FIELDS: tuple[str, ...] = (
    "date",
    "store_id",
    "sku_id",
    "units_sold",
    "on_hand",
    "on_promo",
)

FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")

NAMED_ENGINE_CONFIGS: dict[str, EngineConfig] = {
    "default": EngineConfig(),
    "sensitive": EngineConfig(filter_min_score_threshold=0.55),
    "strict": EngineConfig(filter_min_score_threshold=0.80, min_silent_days=3),
}


class DatasetValidationError(ValueError):
    """Raised when an uploaded dataset fails structural, schema, or quality validation."""


class DatasetNotFoundError(LookupError):
    """Raised when a requested dataset or dataset run does not exist."""


def _sanitize_export_cell(text: str) -> str:
    stripped = text.lstrip()
    if stripped and stripped[0] in FORMULA_PREFIXES:
        return "'" + text
    return text


def _sanitize_json_value(val: Any) -> Any:
    if isinstance(val, str):
        return _sanitize_export_cell(val)
    if isinstance(val, dict):
        return {str(k): _sanitize_json_value(v) for k, v in val.items()}
    if isinstance(val, list):
        return [_sanitize_json_value(item) for item in val]
    return val


def resolve_named_config(config_name: str) -> tuple[str, EngineConfig, str]:
    """Resolve named `EngineConfig` preset and compute its deterministic SHA-256 hash."""
    clean = config_name.strip().lower()
    cfg = NAMED_ENGINE_CONFIGS.get(clean)
    if cfg is None:
        allowed = ", ".join(sorted(NAMED_ENGINE_CONFIGS))
        raise DatasetValidationError(
            f"Unknown config_name '{config_name}'; choose from: {allowed}."
        )
    serialized = json.dumps(asdict(cfg), sort_keys=True, separators=(",", ":"))
    cfg_hash = hashlib.sha256(serialized.encode("utf-8")).hexdigest()
    return clean, cfg, cfg_hash


def compute_engine_code_version() -> str:
    """Compute a deterministic fingerprint across `server/engine/*.py` without VCS calls."""
    engine_dir = Path(__file__).resolve().parents[2] / "engine"
    digest = hashlib.sha256()
    for py_file in sorted(engine_dir.rglob("*.py")):
        rel = py_file.relative_to(engine_dir).as_posix()
        digest.update(rel.encode("utf-8"))
        digest.update(b"\x00")
        digest.update(py_file.read_bytes())
    return f"eng_{digest.hexdigest()[:12]}"


def _read_tabular_header(path: Path, fmt: str) -> list[str]:
    if fmt == "parquet":
        with path.open("rb") as handle:
            return list(pq.ParquetFile(handle).schema_arrow.names)
    with path.open("r", encoding="utf-8", newline="") as handle:
        row = next(csv.reader(handle), None)
        return list(row) if row is not None else []


def _validate_parquet_types(
    path: Path,
    *,
    schema_map: SchemaMap,
) -> None:
    with path.open("rb") as handle:
        arrow_schema = pq.ParquetFile(handle).schema_arrow
    field_by_name = {f.name: f for f in arrow_schema}

    def _is_date_or_str(t: pa.DataType) -> bool:
        return bool(
            pa.types.is_date(t)
            or pa.types.is_timestamp(t)
            or pa.types.is_string(t)
            or pa.types.is_large_string(t)
        )

    def _is_str_like(t: pa.DataType) -> bool:
        if pa.types.is_dictionary(t):
            return _is_str_like(t.value_type)
        return bool(pa.types.is_string(t) or pa.types.is_large_string(t))

    def _is_numeric(t: pa.DataType) -> bool:
        return bool(pa.types.is_integer(t) or pa.types.is_floating(t) or pa.types.is_decimal(t))

    def _is_bool_like(t: pa.DataType) -> bool:
        return bool(pa.types.is_boolean(t) or pa.types.is_integer(t))

    checks: dict[str, tuple[Callable[[pa.DataType], bool], str]] = {
        "date": (_is_date_or_str, "date/timestamp/string"),
        "store_id": (_is_str_like, "string"),
        "sku_id": (_is_str_like, "string"),
        "units_sold": (_is_numeric, "numeric"),
        "on_hand": (_is_numeric, "numeric"),
        "on_promo": (_is_bool_like, "boolean/integer"),
    }
    for canonical, (predicate, label) in checks.items():
        col_name = schema_map.resolve_column(canonical, list(field_by_name))
        if col_name is None:
            raise DatasetValidationError(f"Missing required column for '{canonical}'.")
        field = field_by_name[col_name]
        if not predicate(field.type):
            raise DatasetValidationError(
                f"Parquet column '{col_name}' ({canonical}) has invalid type "
                f"'{field.type}'; expected {label}."
            )


def _validate_labels_csv(path: Path) -> int:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None:
            raise DatasetValidationError("Labels file is missing a header row.")
        lower_cols = {c.strip().lower() for c in reader.fieldnames}
        required = {"date", "store_id", "sku_id", "label_type", "episode_id"}
        missing = sorted(required - lower_cols)
        if missing:
            raise DatasetValidationError(
                f"Labels file missing required dev_truth columns: {', '.join(missing)}."
            )
        count = 0
        for row in reader:
            norm = {k.strip().lower(): (v or "").strip() for k, v in row.items()}
            try:
                date.fromisoformat(norm["date"])
            except ValueError as exc:
                raise DatasetValidationError(
                    f"Labels file contains invalid ISO date '{norm['date']}'."
                ) from exc
            if not norm["store_id"] or not norm["sku_id"] or not norm["episode_id"]:
                raise DatasetValidationError("Labels row missing store_id, sku_id, or episode_id.")
            count += 1
        return count


def _profile_parquet_dataset(parquet_path: Path) -> dict[str, Any]:
    con = duckdb.connect(":memory:")
    try:
        rel = con.read_parquet(str(parquet_path))
        rel.create_view("ds_obs")
        row = con.execute(
            """
            SELECT
                COUNT(*)::BIGINT,
                MIN(CAST(date AS DATE)),
                MAX(CAST(date AS DATE)),
                COUNT(DISTINCT store_id)::BIGINT,
                COUNT(DISTINCT sku_id)::BIGINT,
                SUM(CASE WHEN on_hand IS NULL THEN 1 ELSE 0 END)::BIGINT,
                SUM(CASE WHEN units_sold < 0 THEN 1 ELSE 0 END)::BIGINT
            FROM ds_obs
            """
        ).fetchone()
        if row is None:
            raise DatasetValidationError("Unable to profile dataset observations.")
        total_rows = int(row[0])
        min_d = row[1]
        max_d = row[2]
        n_stores = int(row[3])
        n_skus = int(row[4])
        missing_oh = int(row[5] or 0)
        neg_sales = int(row[6] or 0)
        missing_oh_rate = (missing_oh / total_rows) if total_rows > 0 else 0.0
        return {
            "row_count": total_rows,
            "date_min": min_d,
            "date_max": max_d,
            "store_count": n_stores,
            "sku_count": n_skus,
            "missing_on_hand_count": missing_oh,
            "missing_on_hand_rate": round(missing_oh_rate, 6),
            "negative_units_sold_count": neg_sales,
        }
    finally:
        con.close()


def _build_pure_store_arrays(
    con: duckdb.DuckDBPyConnection,
    store_id: str,
    dates_d64: NDArray[np.datetime64],
    skus_arr: NDArray[np.str_],
) -> tuple[
    NDArray[np.float64],
    NDArray[np.float64],
    NDArray[np.bool_],
    NDArray[np.bool_],
]:
    n_skus = len(skus_arr)
    n_days = len(dates_d64)
    units_sold = np.full((n_skus, n_days), np.nan, dtype=np.float64)
    on_hand = np.full((n_skus, n_days), np.nan, dtype=np.float64)
    on_promo = np.zeros((n_skus, n_days), dtype=bool)
    recorded = np.zeros((n_skus, n_days), dtype=bool)

    arrs = con.execute(
        "SELECT CAST(date AS DATE) AS d, sku_id, CAST(units_sold AS DOUBLE) AS sold, "
        "CAST(on_hand AS DOUBLE) AS stock, on_promo FROM ds_causal WHERE store_id = ?",
        [store_id],
    ).fetchnumpy()
    if len(arrs["d"]) == 0:
        return units_sold, on_hand, on_promo, recorded

    d_pos = np.searchsorted(dates_d64, arrs["d"].astype("datetime64[D]"))
    k_pos = np.searchsorted(skus_arr, arrs["sku_id"].astype(str))
    recorded[k_pos, d_pos] = True
    units_sold[k_pos, d_pos] = np.ma.filled(arrs["sold"].astype(np.float64), np.nan)
    on_hand[k_pos, d_pos] = np.ma.filled(arrs["stock"].astype(np.float64), np.nan)
    on_promo[k_pos, d_pos] = np.ma.filled(arrs["on_promo"].astype(bool), False)
    return units_sold, on_hand, on_promo, recorded


def _load_sidecar_store_formats(storage_dir: Path) -> dict[str, str]:
    formats: dict[str, str] = {}
    sm = storage_dir / "store_master.csv"
    if not sm.is_file():
        return formats
    with sm.open("r", encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            norm = {k.strip().lower(): (v or "").strip() for k, v in row.items()}
            sid = norm.get("store_id") or ""
            fmt = norm.get("store_format") or norm.get("format") or ""
            if sid and fmt:
                formats[sid] = fmt
    return formats


def _load_sidecar_sku_categories(storage_dir: Path) -> dict[str, str | None]:
    cats: dict[str, str | None] = {}
    km = storage_dir / "sku_master.csv"
    if not km.is_file():
        return cats
    with km.open("r", encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            norm = {k.strip().lower(): (v or "").strip() for k, v in row.items()}
            kid = norm.get("sku_id") or ""
            cat = norm.get("category") or ""
            if kid:
                cats[kid] = cat or None
    return cats


def _deterministic_result_hash(
    *,
    dataset_sha256: str,
    config_hash: str,
    code_version: str,
    as_of_from: date | None,
    as_of_to: date | None,
    items: list[DatasetRunResultItem],
) -> str:
    digest = hashlib.sha256()
    header = json.dumps(
        {
            "dataset_sha256": dataset_sha256,
            "config_hash": config_hash,
            "code_version": code_version,
            "as_of_from": as_of_from.isoformat() if as_of_from else None,
            "as_of_to": as_of_to.isoformat() if as_of_to else None,
        },
        sort_keys=True,
    )
    digest.update(header.encode("utf-8"))
    ordered = sorted(
        items,
        key=lambda r: (r.result_date, r.store_id, r.rank, r.sku_id),
    )
    for it in ordered:
        row_json = json.dumps(
            {
                "date": it.result_date.isoformat(),
                "store_id": it.store_id,
                "sku_id": it.sku_id,
                "rank": it.rank,
                "score": round(it.score, 6),
                "predicted_type": it.predicted_type,
                "evidence_status": it.evidence_status,
                "reason": it.reason,
            },
            sort_keys=True,
        )
        digest.update(b"\n")
        digest.update(row_json.encode("utf-8"))
    return digest.hexdigest()


class DatasetService:
    """Product-path service handling dataset uploads, validation, and pure re-runs."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._sf = session_factory
        self._ds_repo = SQLAlchemyDatasetRepository(session_factory)
        self._meta_repo = SQLAlchemySystemMetadataRepository(session_factory)
        self._audit_repo = SQLAlchemyAuditRepository(session_factory)

    def upload_dataset(
        self,
        *,
        scope: Scope,
        parsed: ParsedMultipartUpload,
        uploads_dir: Path,
        max_upload_bytes: int,
    ) -> tuple[DatasetRecord, bool]:
        """Validate upload via `ingest` + `schema_map.yaml` and register immutable version."""
        if scope.role != Role.ADMIN:
            raise PermissionError("Only ADMIN users may upload datasets.")

        schema_map = load_schema_map()
        obs_part = parsed.files["observations"]

        # Composite content hash across observations + sidecars keeps differing bundles distinct.
        bundle_hasher = hashlib.sha256()
        for key in sorted(parsed.files):
            bundle_hasher.update(key.encode("utf-8"))
            bundle_hasher.update(b":")
            bundle_hasher.update(parsed.files[key].sha256.encode("utf-8"))
            bundle_hasher.update(b"\n")
        dataset_sha256 = bundle_hasher.hexdigest()

        existing = self._ds_repo.get_dataset_by_sha256(scope, dataset_sha256)
        if existing is not None and existing.status == DatasetStatus.READY:
            return existing, True

        # Pre-flight validation strictly BEFORE storing into permanent DATA_DIR/uploads/<sha256>/
        obs_limits = schema_map.limits
        if max_upload_bytes < obs_limits.max_file_bytes:
            from app.services.ingest.safety import SafetyLimits

            eff_limits = SafetyLimits(
                max_file_bytes=max_upload_bytes,
                max_rows=obs_limits.max_rows,
                max_cols=obs_limits.max_cols,
                parse_timeout_seconds=obs_limits.parse_timeout_seconds,
                max_row_chars=obs_limits.max_row_chars,
            )
            eff_schema = SchemaMap(
                version=schema_map.version,
                limits=eff_limits,
                quality_gates=schema_map.quality_gates,
                column_aliases=schema_map.column_aliases,
            )
        else:
            eff_limits = obs_limits
            eff_schema = schema_map

        try:
            detected_fmt = run_safe_parse_preflight(obs_part.staged_path, eff_limits)
        except UploadSafetyError as exc:
            raise DatasetValidationError(str(exc)) from exc

        if detected_fmt not in {"csv", "parquet"}:
            raise DatasetValidationError(
                f"Observations upload must be CSV or Parquet; sniffed '{detected_fmt}'."
            )

        header = _read_tabular_header(obs_part.staged_path, detected_fmt)
        missing_cols = [
            col
            for col in REQUIRED_OBSERVATION_FIELDS
            if eff_schema.resolve_column(col, header) is None
        ]
        if missing_cols:
            raise DatasetValidationError(
                f"Observations file missing required column(s): {', '.join(missing_cols)}."
            )

        if detected_fmt == "parquet":
            _validate_parquet_types(obs_part.staged_path, schema_map=eff_schema)

        # Validate optional sidecar files before saving permanently
        sidecar_info: dict[str, dict[str, Any]] = {}
        has_labels = False
        labels_row_count = 0
        for sidecar_key in (
            "store_master",
            "sku_master",
            "promotion_calendar",
            "holiday_calendar",
            "labels",
        ):
            part = parsed.files.get(sidecar_key)
            if part is None:
                continue
            try:
                s_fmt = run_safe_parse_preflight(part.staged_path, eff_limits)
            except UploadSafetyError as exc:
                raise DatasetValidationError(f"Invalid {sidecar_key}: {exc}") from exc
            if s_fmt not in {"csv", "parquet"}:
                raise DatasetValidationError(
                    f"Sidecar '{sidecar_key}' must be CSV or Parquet (sniffed '{s_fmt}')."
                )
            if sidecar_key == "labels":
                if s_fmt != "csv":
                    raise DatasetValidationError("Labels file must be a CSV in dev_truth format.")
                labels_row_count = _validate_labels_csv(part.staged_path)
                has_labels = True
            sidecar_info[sidecar_key] = {
                "sha256": part.sha256,
                "byte_size": part.byte_size,
                "format": s_fmt,
            }

        with tempfile.TemporaryDirectory(prefix="pr_ds_stage_") as work_tmp:
            work_dir = Path(work_tmp)
            try:
                outcome = ingest_file(
                    obs_part.staged_path,
                    metadata_repo=self._meta_repo,
                    audit_repo=None,
                    raw_store_dir=work_dir / "_raw",
                    parquet_dir=work_dir / "_pq",
                    reports_dir=work_dir,
                    schema_map=eff_schema,
                    source_kind=SourceKind.REAL,
                    reference_date=date(2100, 1, 1),
                    update_catalog=False,
                )
            except (QualityGateError, UploadSafetyError) as exc:
                raise DatasetValidationError(str(exc)) from exc

            if outcome.duplicate_count > 0:
                raise DatasetValidationError(
                    f"Rejected dataset: {outcome.duplicate_count} duplicate "
                    "(date, store_id, sku_id) key(s) detected."
                )
            if outcome.rows_out == 0 or outcome.parquet_path is None:
                raise DatasetValidationError(
                    "Rejected dataset: zero valid observation rows remain."
                )

            profile = _profile_parquet_dataset(outcome.parquet_path)
            if profile["missing_on_hand_rate"] > 0.50:
                raise DatasetValidationError(
                    f"Rejected dataset: missing on_hand_eod share "
                    f"{profile['missing_on_hand_rate']:.1%} exceeds 50% limit."
                )

            # Persist immutable content-addressed version under DATA_DIR/uploads/<sha256>/
            target_dir = (uploads_dir / dataset_sha256).resolve()
            if not target_dir.is_relative_to(uploads_dir.resolve()):
                raise DatasetValidationError("Invalid upload storage path.")
            target_dir.mkdir(parents=True, exist_ok=True)

            final_pq = target_dir / "observations.parquet"
            shutil.copy2(outcome.parquet_path, final_pq)
            final_report = target_dir / "validation_report.md"
            if outcome.report_path is not None and outcome.report_path.is_file():
                final_report.write_text(
                    _sanitize_export_cell(outcome.report_path.read_text(encoding="utf-8")),
                    encoding="utf-8",
                )

            q_rows = self._meta_repo.list_quarantine_rows(outcome.run_id, limit=200)
            q_payload = [
                {
                    "row_number": q.row_number,
                    "reason": _sanitize_export_cell(q.reason),
                    "raw_payload": _sanitize_json_value(q.raw_payload),
                }
                for q in q_rows
            ]
            (target_dir / "quarantine_report.json").write_text(
                json.dumps(q_payload, indent=2),
                encoding="utf-8",
            )

            for sidecar_key, info in sidecar_info.items():
                part = parsed.files[sidecar_key]
                ext = ".parquet" if info["format"] == "parquet" else ".csv"
                shutil.copy2(part.staged_path, target_dir / f"{sidecar_key}{ext}")

        raw_name = parsed.fields.get("name") or f"dataset-{dataset_sha256[:10]}"
        safe_name = _sanitize_export_cell(raw_name[:120]) or f"dataset-{dataset_sha256[:10]}"
        now = datetime.now(UTC)
        record = DatasetRecord(
            dataset_id=f"ds_{dataset_sha256[:16]}",
            name=safe_name,
            sha256=dataset_sha256,
            byte_size=obs_part.byte_size,
            row_count=int(profile["row_count"]),
            date_min=profile["date_min"],
            date_max=profile["date_max"],
            store_count=int(profile["store_count"]),
            sku_count=int(profile["sku_count"]),
            status=DatasetStatus.READY,
            validation_report_path=str(final_report),
            uploaded_by=scope.user_id,
            created_at=now,
            storage_path=str(target_dir),
            schema_map_version=eff_schema.version,
            has_labels=has_labels,
            metadata={
                "ingest_run_id": outcome.run_id,
                "quarantined_rows": outcome.rows_quarantined,
                "duplicate_count": outcome.duplicate_count,
                "missing_on_hand_rate": profile["missing_on_hand_rate"],
                "negative_units_sold_count": profile["negative_units_sold_count"],
                "missing_day_rate": outcome.missing_day_rate,
                "sidecars": sidecar_info,
                "labels_row_count": labels_row_count,
            },
        )
        saved = self._ds_repo.upsert_dataset(scope, record)
        append_audit_event(
            self._audit_repo,
            actor_user_id=scope.user_id,
            action="dataset.uploaded",
            target_type="dataset",
            target_id=saved.dataset_id,
            details={
                "sha256": saved.sha256,
                "row_count": saved.row_count,
                "store_count": saved.store_count,
                "sku_count": saved.sku_count,
                "has_labels": saved.has_labels,
            },
            source=SourceKind.REAL,
            now=now,
        )
        return saved, False

    def list_datasets(
        self, scope: Scope, *, limit: int = 50, offset: int = 0
    ) -> list[DatasetRecord]:
        """List registered dataset versions."""
        return self._ds_repo.list_datasets(scope, limit=limit, offset=offset)

    def get_dataset_detail(
        self, scope: Scope, *, dataset_id: str
    ) -> tuple[DatasetRecord, list[DatasetRunRecord]]:
        """Fetch one dataset plus its recorded runs."""
        ds = self._ds_repo.get_dataset(scope, dataset_id)
        if ds is None:
            raise DatasetNotFoundError(f"Dataset '{dataset_id}' not found.")
        runs = self._ds_repo.list_runs_for_dataset(scope, dataset_id=dataset_id, limit=50)
        return ds, runs

    def trigger_run(
        self,
        *,
        scope: Scope,
        dataset_id: str,
        config_name: str = "default",
        as_of_from: date | None = None,
        as_of_to: date | None = None,
    ) -> tuple[DatasetRunRecord, bool]:
        """Queue a reproducible run or return an existing identical finished run."""
        if scope.role != Role.ADMIN:
            raise PermissionError("Only ADMIN users may trigger dataset runs.")
        ds = self._ds_repo.get_dataset(scope, dataset_id)
        if ds is None:
            raise DatasetNotFoundError(f"Dataset '{dataset_id}' not found.")
        if ds.status != DatasetStatus.READY:
            raise DatasetValidationError(
                f"Dataset '{dataset_id}' status is '{ds.status}', not ready."
            )
        if as_of_from is not None and as_of_to is not None and as_of_from > as_of_to:
            raise DatasetValidationError("as_of_from cannot be after as_of_to.")

        clean_cfg_name, _cfg, cfg_hash = resolve_named_config(config_name)
        code_ver = compute_engine_code_version()
        idem_seed = (
            f"{ds.sha256}||{cfg_hash}||{code_ver}||"
            f"{as_of_from.isoformat() if as_of_from else '*'}||"
            f"{as_of_to.isoformat() if as_of_to else '*'}"
        )
        idem_key = hashlib.sha256(idem_seed.encode("utf-8")).hexdigest()[:48]
        now = datetime.now(UTC)

        run_id = f"drun_{uuid.uuid4().hex[:16]}"
        candidate_run = DatasetRunRecord(
            run_id=run_id,
            dataset_id=ds.dataset_id,
            idempotency_key=idem_key,
            config_name=clean_cfg_name,
            config_hash=cfg_hash,
            code_version=code_ver,
            as_of_from=as_of_from,
            as_of_to=as_of_to,
            status=DatasetRunStatus.QUEUED,
            progress=0.0,
            started_at=now,
            finished_at=None,
            result_hash=None,
            report_path=None,
            accuracy_status="measured" if ds.has_labels else "accuracy unmeasured",
            precision_at_20=None,
            summary={"stores_completed": [], "low_evidence_count": 0, "scored_count": 0},
            created_by=scope.user_id,
            created_at=now,
        )
        saved_run, reused = self._ds_repo.create_run_if_idle(scope, candidate_run)
        if not reused:
            # Mirror run into Prompt 13 `job_runs` ledger for unified operational tracking.
            self._meta_repo.upsert_job_run(
                JobRun(
                    job_id=saved_run.run_id,
                    job_type="dataset_run",
                    idempotency_key=f"drun:{saved_run.run_id}",
                    status=JobStatus.PENDING,
                    params={
                        "dataset_id": ds.dataset_id,
                        "config_name": clean_cfg_name,
                        "config_hash": cfg_hash,
                        "code_version": code_ver,
                    },
                    checkpoint={"stores_completed": [], "progress": 0.0},
                    error_message=None,
                    actor_user_id=scope.user_id,
                    source=SourceKind.REAL,
                    started_at=now,
                    updated_at=now,
                    finished_at=None,
                )
            )
            append_audit_event(
                self._audit_repo,
                actor_user_id=scope.user_id,
                action="dataset.run_queued",
                target_type="dataset_run",
                target_id=saved_run.run_id,
                details={
                    "dataset_id": ds.dataset_id,
                    "config_name": clean_cfg_name,
                    "config_hash": cfg_hash,
                    "code_version": code_ver,
                },
                source=SourceKind.REAL,
                now=now,
            )
        return saved_run, reused

    def execute_run(
        self,
        *,
        scope: Scope,
        run_id: str,
        on_store_done: Callable[[str], None] | None = None,
    ) -> DatasetRunRecord:
        """Run pure engine on `DATA_DIR/uploads/<sha256>/`, supporting resume & cancel."""
        run = self._ds_repo.get_run(scope, run_id)
        if run is None:
            raise DatasetNotFoundError(f"Run '{run_id}' not found.")
        if run.status in {DatasetRunStatus.DONE, DatasetRunStatus.CANCELLED}:
            return run

        ds = self._ds_repo.get_dataset(scope, run.dataset_id)
        if ds is None:
            raise DatasetNotFoundError(f"Dataset '{run.dataset_id}' not found.")

        _cfg_name, cfg, _cfg_hash = resolve_named_config(run.config_name)
        storage_dir = Path(ds.storage_path)
        pq_path = storage_dir / "observations.parquet"
        if not pq_path.is_file():
            raise DatasetNotFoundError(f"Dataset Parquet missing for '{ds.dataset_id}'.")

        self._ds_repo.update_run_state(scope, run_id=run_id, status=DatasetRunStatus.RUNNING)
        self._meta_repo.upsert_job_run(
            JobRun(
                job_id=run_id,
                job_type="dataset_run",
                idempotency_key=f"drun:{run_id}",
                status=JobStatus.RUNNING,
                params={"dataset_id": ds.dataset_id, "config_name": run.config_name},
                checkpoint=dict(run.summary),
                error_message=None,
                actor_user_id=scope.user_id,
                source=SourceKind.REAL,
                started_at=run.started_at,
                updated_at=datetime.now(UTC),
                finished_at=None,
            )
        )

        ckpt_summary: dict[str, Any] = dict(run.summary)
        con = duckdb.connect(":memory:")
        try:
            rel = con.read_parquet(str(pq_path))
            rel.create_view("ds_raw")
            if run.as_of_to is not None:
                con.execute(
                    "CREATE OR REPLACE TEMP TABLE ds_causal AS "
                    "SELECT * FROM ds_raw WHERE CAST(date AS DATE) <= ?",
                    [run.as_of_to],
                )
            else:
                con.execute("CREATE OR REPLACE TEMP TABLE ds_causal AS SELECT * FROM ds_raw")

            store_ids = [
                str(r[0])
                for r in con.execute(
                    "SELECT DISTINCT store_id FROM ds_causal ORDER BY store_id"
                ).fetchall()
            ]
            obs_dates: list[date] = [
                r[0]
                for r in con.execute(
                    "SELECT DISTINCT CAST(date AS DATE) AS d FROM ds_causal ORDER BY d"
                ).fetchall()
            ]
            sku_ids = [
                str(r[0])
                for r in con.execute(
                    "SELECT DISTINCT sku_id FROM ds_causal ORDER BY sku_id"
                ).fetchall()
            ]
            if not store_ids or not obs_dates or not sku_ids:
                raise DatasetValidationError("No rows within requested as_of window.")

            # Include trailing morning day (max_obs + 1) when inside as_of_to so as-of
            # truncated datasets match full datasets for every date whose D-1 is present.
            full_dates = list(obs_dates)
            next_morning = obs_dates[-1] + timedelta(days=1)
            if run.as_of_to is None or next_morning <= run.as_of_to:
                full_dates.append(next_morning)

            emit_dates = frozenset(
                d
                for d in full_dates
                if (run.as_of_from is None or d >= run.as_of_from)
                and (run.as_of_to is None or d <= run.as_of_to)
            )
            dates_d64 = np.array([d.isoformat() for d in full_dates], dtype="datetime64[D]")
            skus_arr = np.array(sku_ids, dtype=str)
            store_formats = _load_sidecar_store_formats(storage_dir)
            sku_categories = _load_sidecar_sku_categories(storage_dir)

            accumulator = ChainSignalAccumulator(dates=full_dates, sku_ids=sku_ids, config=cfg)
            for sid in store_ids:
                u_sold, on_h, _on_p, rec = _build_pure_store_arrays(con, sid, dates_d64, skus_arr)
                accumulator.add_store(
                    store_format=store_formats.get(sid, "standard"),
                    units_sold=u_sold,
                    on_hand=on_h,
                    recorded=rec,
                )
            chain_signals = accumulator.build()

            sys_acc = SystemicSignalAccumulator(dates=full_dates, sku_ids=sku_ids, config=cfg)
            for sid in store_ids:
                u_sold, on_h, on_p, rec = _build_pure_store_arrays(con, sid, dates_d64, skus_arr)
                post_b, sil_b, oh_b, lost_b, elig_b = collect_store_morning_systemic_inputs(
                    dates=full_dates,
                    sku_ids=sku_ids,
                    store_format=store_formats.get(sid, "standard"),
                    units_sold=u_sold,
                    on_hand=on_h,
                    recorded=rec,
                    on_promo=on_p,
                    chain_signals=chain_signals,
                    config=cfg,
                )
                sys_acc.add_store(
                    store_id=sid,
                    recorded=rec,
                    units_sold=u_sold,
                    on_hand=on_h,
                    posterior_before_day=post_b,
                    silent_days_before_day=sil_b,
                    last_on_hand_before_day=oh_b,
                    expected_lost_before_day=lost_b,
                    eligible_mask=elig_b,
                )
            sys_res = sys_acc.build()

            done_stores: list[str] = [str(s) for s in run.summary.get("stores_completed", [])]
            low_ev_count = int(run.summary.get("low_evidence_count", 0))
            scored_count = int(run.summary.get("scored_count", 0))
            date_to_idx = {d: i for i, d in enumerate(full_dates)}
            sku_to_idx = {s: i for i, s in enumerate(sku_ids)}

            for store_idx, sid in enumerate(store_ids):
                latest_run = self._ds_repo.get_run(scope, run_id)
                if latest_run is not None and latest_run.status == DatasetRunStatus.CANCELLED:
                    self._meta_repo.upsert_job_run(
                        JobRun(
                            job_id=run_id,
                            job_type="dataset_run",
                            idempotency_key=f"drun:{run_id}",
                            status=JobStatus.INTERRUPTED,
                            params={"dataset_id": ds.dataset_id, "cancelled": True},
                            checkpoint=dict(latest_run.summary),
                            error_message="Run cancelled by admin.",
                            actor_user_id=scope.user_id,
                            source=SourceKind.REAL,
                            started_at=run.started_at,
                            updated_at=datetime.now(UTC),
                            finished_at=datetime.now(UTC),
                        )
                    )
                    return latest_run

                if sid in done_stores:
                    continue

                u_sold, on_h, on_p, rec = _build_pure_store_arrays(con, sid, dates_d64, skus_arr)
                pipeline_res = run_store_pipeline(
                    store_id=sid,
                    dates=full_dates,
                    sku_ids=sku_ids,
                    units_sold=u_sold,
                    on_hand=on_h,
                    recorded=rec,
                    on_promo=on_p,
                    store_format=store_formats.get(sid, "standard"),
                    chain_signals=chain_signals,
                    sku_categories=sku_categories if sku_categories else None,
                    emit_dates=emit_dates,
                    systemic_skus_by_date=sys_res.systemic_skus_by_date,
                    config=cfg,
                    log_disabled_features=(store_idx == 0),
                )
                demand_est = pipeline_res.demand_estimate
                by_date: dict[date, list[DatasetRunResultItem]] = defaultdict(list)

                for cand in pipeline_res.candidates:
                    d_i = date_to_idx[cand.candidate_date]
                    k_i = sku_to_idx[cand.sku_id]
                    is_abstain = bool(demand_est.abstain[k_i, d_i])
                    ev_status = "low_evidence" if is_abstain else "scored"
                    if is_abstain:
                        low_ev_count += 1
                    else:
                        scored_count += 1
                    rid_digest = hashlib.sha256(
                        f"{run_id}||{cand.candidate_date.isoformat()}||{sid}||{cand.sku_id}".encode()
                    ).hexdigest()[:24]
                    by_date[cand.candidate_date].append(
                        DatasetRunResultItem(
                            result_id=f"dres_{rid_digest}",
                            run_id=run_id,
                            result_date=cand.candidate_date,
                            store_id=sid,
                            sku_id=cand.sku_id,
                            rank=cand.rank,
                            score=0.0 if is_abstain else round(cand.score, 6),
                            predicted_type="" if is_abstain else cand.predicted_type,
                            reason=(
                                "Low evidence: insufficient SKU history for statistical scoring."
                                if is_abstain
                                else _sanitize_export_cell(cand.reason)
                            ),
                            evidence_status=ev_status,
                            evidence=_sanitize_json_value(dict(cand.evidence)),
                        )
                    )

                # Cold-start honesty: if a date inside emit_dates has positive-stock SKUs
                # whose history < min_history_days so zero scored alerts fired, surface
                # explicit `low_evidence` items instead of scoring them normally.
                for target_d in sorted(emit_dates):
                    if by_date.get(target_d):
                        continue
                    cold_d_i = date_to_idx.get(target_d)
                    if cold_d_i is None or cold_d_i == 0:
                        continue
                    cold_items: list[DatasetRunResultItem] = []
                    prev_oh = on_h[:, cold_d_i - 1]
                    abstain_col = demand_est.abstain[:, cold_d_i]
                    for k_i, kid in enumerate(sku_ids):
                        if not (
                            abstain_col[k_i] and np.isfinite(prev_oh[k_i]) and prev_oh[k_i] > 0
                        ):
                            continue
                        rank_num = len(cold_items) + 1
                        if rank_num > cfg.max_per_store_day:
                            break
                        rid_digest = hashlib.sha256(
                            f"{run_id}||{target_d.isoformat()}||{sid}||{kid}".encode()
                        ).hexdigest()[:24]
                        cold_items.append(
                            DatasetRunResultItem(
                                result_id=f"dres_{rid_digest}",
                                run_id=run_id,
                                result_date=target_d,
                                store_id=sid,
                                sku_id=kid,
                                rank=rank_num,
                                score=0.0,
                                predicted_type="",
                                reason="Low evidence: cold start (< minimum history days).",
                                evidence_status="low_evidence",
                                evidence={
                                    "abstain": True,
                                    "last_on_hand": round(float(prev_oh[k_i]), 2),
                                },
                            )
                        )
                        low_ev_count += 1
                    if cold_items:
                        by_date[target_d] = cold_items

                store_results = [it for d_key in sorted(by_date) for it in by_date[d_key]]
                done_stores.append(sid)
                prog = round(len(done_stores) / len(store_ids), 4)
                ckpt_summary = {
                    "stores_completed": list(done_stores),
                    "total_stores": len(store_ids),
                    "low_evidence_count": low_ev_count,
                    "scored_count": scored_count,
                }
                self._ds_repo.save_run_store_results(
                    scope,
                    run_id=run_id,
                    store_id=sid,
                    progress=prog,
                    summary=ckpt_summary,
                    results=store_results,
                )
                self._meta_repo.upsert_job_run(
                    JobRun(
                        job_id=run_id,
                        job_type="dataset_run",
                        idempotency_key=f"drun:{run_id}",
                        status=JobStatus.RUNNING,
                        params={"dataset_id": ds.dataset_id, "config_name": run.config_name},
                        checkpoint={"stores_completed": list(done_stores), "progress": prog},
                        error_message=None,
                        actor_user_id=scope.user_id,
                        source=SourceKind.REAL,
                        started_at=run.started_at,
                        updated_at=datetime.now(UTC),
                        finished_at=None,
                    )
                )
                if on_store_done is not None:
                    on_store_done(sid)
        except Exception as exc:
            fail_ts = datetime.now(UTC)
            self._ds_repo.update_run_state(
                scope,
                run_id=run_id,
                status=DatasetRunStatus.FAILED,
                finished_at=fail_ts,
                summary={
                    **ckpt_summary,
                    "error": f"{type(exc).__name__}: {str(exc)[:300]}",
                },
            )
            raise
        finally:
            con.close()

        all_items = self._ds_repo.list_all_run_results(scope, run_id=run_id)
        res_hash = _deterministic_result_hash(
            dataset_sha256=ds.sha256,
            config_hash=run.config_hash,
            code_version=run.code_version,
            as_of_from=run.as_of_from,
            as_of_to=run.as_of_to,
            items=all_items,
        )

        labels_path = storage_dir / "labels.csv"
        accuracy_status = "accuracy unmeasured"
        precision_val: float | None = None
        if ds.has_labels and labels_path.is_file():
            preds_by_sd: dict[tuple[date, str], list[str]] = defaultdict(list)
            pred_types: dict[tuple[date, str, str], str] = {}
            for item in all_items:
                preds_by_sd[(item.result_date, item.store_id)].append(item.sku_id)
                pred_types[(item.result_date, item.store_id, item.sku_id)] = item.predicted_type

            truth_rows: list[TruthEvalRow] = []
            pos_map: dict[tuple[date, str], set[str]] = defaultdict(set)
            with labels_path.open("r", encoding="utf-8-sig", newline="") as handle:
                for row in csv.DictReader(handle):
                    norm = {k.strip().lower(): (v or "").strip() for k, v in row.items()}
                    td = date.fromisoformat(norm["date"])
                    if run.as_of_from is not None and td < run.as_of_from:
                        continue
                    if run.as_of_to is not None and td > run.as_of_to:
                        continue
                    ltype = norm["label_type"].lower()
                    truth_rows.append(
                        TruthEvalRow(
                            obs_date=td,
                            store_id=norm["store_id"],
                            sku_id=norm["sku_id"],
                            label_type=ltype,
                            episode_id=norm["episode_id"],
                        )
                    )
                    if ltype in POSITIVE_TYPES:
                        pos_map[(td, norm["store_id"])].add(norm["sku_id"])

            if truth_rows:
                eval_res = evaluate_predictions(
                    predictions_by_store_day=preds_by_sd,
                    positives_by_store_day=pos_map,
                    truth_rows=truth_rows,
                    predicted_types=pred_types,
                    source_label="uploaded_labels",
                )
                accuracy_status = "measured"
                precision_val = round(eval_res.precision_at_k, 6)

        run_report_path = storage_dir / f"run_{run_id}_summary.json"
        run_report_path.write_text(
            json.dumps(
                {
                    "run_id": run_id,
                    "dataset_id": ds.dataset_id,
                    "dataset_sha256": ds.sha256,
                    "config_name": run.config_name,
                    "config_hash": run.config_hash,
                    "code_version": run.code_version,
                    "as_of_from": run.as_of_from.isoformat() if run.as_of_from else None,
                    "as_of_to": run.as_of_to.isoformat() if run.as_of_to else None,
                    "result_hash": res_hash,
                    "accuracy_status": accuracy_status,
                    "precision_at_20": precision_val,
                    "total_rows": len(all_items),
                },
                indent=2,
            ),
            encoding="utf-8",
        )

        done_ts = datetime.now(UTC)
        final_summary = {
            "stores_completed": done_stores,
            "total_stores": len(done_stores),
            "low_evidence_count": sum(
                1 for it in all_items if it.evidence_status == "low_evidence"
            ),
            "scored_count": sum(1 for it in all_items if it.evidence_status == "scored"),
            "total_rows": len(all_items),
        }
        updated = self._ds_repo.update_run_state(
            scope,
            run_id=run_id,
            status=DatasetRunStatus.DONE,
            progress=1.0,
            finished_at=done_ts,
            result_hash=res_hash,
            report_path=str(run_report_path),
            accuracy_status=accuracy_status,
            precision_at_20=precision_val,
            summary=final_summary,
        )
        self._meta_repo.upsert_job_run(
            JobRun(
                job_id=run_id,
                job_type="dataset_run",
                idempotency_key=f"drun:{run_id}",
                status=JobStatus.COMPLETED,
                params={"dataset_id": ds.dataset_id, "config_name": run.config_name},
                checkpoint={
                    "stores_completed": done_stores,
                    "progress": 1.0,
                    "result_hash": res_hash,
                },
                error_message=None,
                actor_user_id=scope.user_id,
                source=SourceKind.REAL,
                started_at=run.started_at,
                updated_at=done_ts,
                finished_at=done_ts,
            )
        )
        if updated is None:
            raise RuntimeError(f"Failed to persist completion state for run '{run_id}'.")
        return updated

    def execute_run_safe(self, *, scope: Scope, run_id: str) -> None:
        """Background-task wrapper executing `execute_run` cleanly without leaking exceptions."""
        try:
            self.execute_run(scope=scope, run_id=run_id)
        except Exception:
            # Already persisted as FAILED inside `execute_run`.
            return

    def get_run(self, scope: Scope, *, run_id: str) -> DatasetRunRecord:
        """Fetch one dataset run record."""
        run = self._ds_repo.get_run(scope, run_id)
        if run is None:
            raise DatasetNotFoundError(f"Run '{run_id}' not found.")
        return run

    def list_run_lists(
        self,
        scope: Scope,
        *,
        run_id: str,
        target_date: date | None = None,
        store_id: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[DatasetRunResultItem]:
        """List ranked run results for `run_id`, optionally filtered by date and store."""
        run = self._ds_repo.get_run(scope, run_id)
        if run is None:
            raise DatasetNotFoundError(f"Run '{run_id}' not found.")
        return self._ds_repo.list_run_results(
            scope,
            run_id=run_id,
            result_date=target_date,
            store_id=store_id,
            limit=limit,
            offset=offset,
        )

    def cancel_run(self, scope: Scope, *, run_id: str) -> DatasetRunRecord:
        """Cancel a queued or running run cleanly."""
        if scope.role != Role.ADMIN:
            raise PermissionError("Only ADMIN users may cancel dataset runs.")
        now = datetime.now(UTC)
        cancelled = self._ds_repo.cancel_run(scope, run_id=run_id, finished_at=now)
        if cancelled is None:
            raise DatasetNotFoundError(f"Run '{run_id}' not found.")
        append_audit_event(
            self._audit_repo,
            actor_user_id=scope.user_id,
            action="dataset.run_cancelled",
            target_type="dataset_run",
            target_id=run_id,
            details={"status": str(cancelled.status)},
            source=SourceKind.REAL,
            now=now,
        )
        return cancelled


__all__ = [
    "ActiveRunConflictError",
    "DatasetNotFoundError",
    "DatasetService",
    "DatasetValidationError",
    "ScopeError",
    "compute_engine_code_version",
    "resolve_named_config",
]
