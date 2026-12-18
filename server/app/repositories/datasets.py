"""Scoped SQLAlchemy repository for immutable datasets, pure engine runs, and results."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, sessionmaker

from app.domain.models import (
    DatasetRecord,
    DatasetRunRecord,
    DatasetRunResultItem,
    DatasetRunStatus,
    DatasetStatus,
)
from app.domain.scope import Role, Scope
from app.repositories.base import ActiveRunConflictError, ScopeError
from app.repositories.orm import DatasetORM, DatasetRunORM, DatasetRunResultORM


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def _as_utc_opt(dt: datetime | None) -> datetime | None:
    return _as_utc(dt) if dt is not None else None


def _require_admin_scope(scope: Scope) -> None:
    if scope.role != Role.ADMIN:
        raise ScopeError("Dataset repository access requires ADMIN scope.")


def _to_dataset(row: DatasetORM) -> DatasetRecord:
    return DatasetRecord(
        dataset_id=row.dataset_id,
        name=row.name,
        sha256=row.sha256,
        byte_size=row.byte_size,
        row_count=row.row_count,
        date_min=row.date_min,
        date_max=row.date_max,
        store_count=row.store_count,
        sku_count=row.sku_count,
        status=DatasetStatus(row.status),
        validation_report_path=row.validation_report_path,
        uploaded_by=row.uploaded_by,
        created_at=_as_utc(row.created_at),
        storage_path=row.storage_path,
        schema_map_version=row.schema_map_version,
        has_labels=row.has_labels,
        metadata=dict(row.metadata_json),
    )


def _to_run(row: DatasetRunORM) -> DatasetRunRecord:
    return DatasetRunRecord(
        run_id=row.run_id,
        dataset_id=row.dataset_id,
        idempotency_key=row.idempotency_key,
        config_name=row.config_name,
        config_hash=row.config_hash,
        code_version=row.code_version,
        as_of_from=row.as_of_from,
        as_of_to=row.as_of_to,
        status=DatasetRunStatus(row.status),
        progress=row.progress,
        started_at=_as_utc(row.started_at),
        finished_at=_as_utc_opt(row.finished_at),
        result_hash=row.result_hash,
        report_path=row.report_path,
        accuracy_status=row.accuracy_status,
        precision_at_20=row.precision_at_20,
        summary=dict(row.summary_json),
        created_by=row.created_by,
        created_at=_as_utc(row.created_at),
    )


def _to_result(row: DatasetRunResultORM) -> DatasetRunResultItem:
    return DatasetRunResultItem(
        result_id=row.result_id,
        run_id=row.run_id,
        result_date=row.result_date,
        store_id=row.store_id,
        sku_id=row.sku_id,
        rank=row.rank,
        score=row.score,
        predicted_type=row.predicted_type,
        reason=row.reason,
        evidence_status=row.evidence_status,
        evidence=dict(row.evidence_json),
    )


class SQLAlchemyDatasetRepository:
    """SQLAlchemy adapter for versioned dataset records and run result persistence."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def get_dataset_by_sha256(self, scope: Scope, sha256: str) -> DatasetRecord | None:
        """Return existing dataset matching `sha256` if `scope` permits admin dataset access."""
        _require_admin_scope(scope)
        with self._session_factory() as db:
            row = db.scalars(select(DatasetORM).where(DatasetORM.sha256 == sha256)).first()
            return _to_dataset(row) if row is not None else None

    def get_dataset(self, scope: Scope, dataset_id: str) -> DatasetRecord | None:
        """Return one dataset record by ID."""
        _require_admin_scope(scope)
        with self._session_factory() as db:
            row = db.get(DatasetORM, dataset_id)
            return _to_dataset(row) if row is not None else None

    def list_datasets(
        self,
        scope: Scope,
        *,
        limit: int = 50,
        offset: int = 0,
    ) -> list[DatasetRecord]:
        """List registered datasets newest first."""
        _require_admin_scope(scope)
        with self._session_factory() as db:
            stmt = (
                select(DatasetORM)
                .order_by(DatasetORM.created_at.desc(), DatasetORM.dataset_id.desc())
                .offset(offset)
                .limit(limit)
            )
            return [_to_dataset(r) for r in db.scalars(stmt).all()]

    def upsert_dataset(self, scope: Scope, dataset: DatasetRecord) -> DatasetRecord:
        """Create or update a dataset record."""
        _require_admin_scope(scope)
        with self._session_factory() as db, db.begin():
            existing = db.get(DatasetORM, dataset.dataset_id)
            if existing is None:
                db.add(
                    DatasetORM(
                        dataset_id=dataset.dataset_id,
                        name=dataset.name,
                        sha256=dataset.sha256,
                        byte_size=dataset.byte_size,
                        row_count=dataset.row_count,
                        date_min=dataset.date_min,
                        date_max=dataset.date_max,
                        store_count=dataset.store_count,
                        sku_count=dataset.sku_count,
                        status=str(dataset.status),
                        validation_report_path=dataset.validation_report_path,
                        uploaded_by=dataset.uploaded_by,
                        created_at=dataset.created_at,
                        storage_path=dataset.storage_path,
                        schema_map_version=dataset.schema_map_version,
                        has_labels=dataset.has_labels,
                        metadata_json=dict(dataset.metadata),
                    )
                )
            else:
                existing.name = dataset.name
                existing.byte_size = dataset.byte_size
                existing.row_count = dataset.row_count
                existing.date_min = dataset.date_min
                existing.date_max = dataset.date_max
                existing.store_count = dataset.store_count
                existing.sku_count = dataset.sku_count
                existing.status = str(dataset.status)
                existing.validation_report_path = dataset.validation_report_path
                existing.storage_path = dataset.storage_path
                existing.schema_map_version = dataset.schema_map_version
                existing.has_labels = dataset.has_labels
                existing.metadata_json = dict(dataset.metadata)
        return dataset

    def get_run_by_idempotency_key(
        self, scope: Scope, idempotency_key: str
    ) -> DatasetRunRecord | None:
        """Fetch an existing dataset run matching `idempotency_key`."""
        _require_admin_scope(scope)
        with self._session_factory() as db:
            row = db.scalars(
                select(DatasetRunORM).where(DatasetRunORM.idempotency_key == idempotency_key)
            ).first()
            return _to_run(row) if row is not None else None

    def get_run(self, scope: Scope, run_id: str) -> DatasetRunRecord | None:
        """Fetch one dataset run by ID."""
        _require_admin_scope(scope)
        with self._session_factory() as db:
            row = db.get(DatasetRunORM, run_id)
            return _to_run(row) if row is not None else None

    def list_runs_for_dataset(
        self,
        scope: Scope,
        *,
        dataset_id: str,
        limit: int = 50,
        offset: int = 0,
    ) -> list[DatasetRunRecord]:
        """List runs associated with `dataset_id`, newest first."""
        _require_admin_scope(scope)
        with self._session_factory() as db:
            stmt = (
                select(DatasetRunORM)
                .where(DatasetRunORM.dataset_id == dataset_id)
                .order_by(DatasetRunORM.created_at.desc(), DatasetRunORM.run_id.desc())
                .offset(offset)
                .limit(limit)
            )
            return [_to_run(r) for r in db.scalars(stmt).all()]

    def create_run_if_idle(
        self,
        scope: Scope,
        run: DatasetRunRecord,
    ) -> tuple[DatasetRunRecord, bool]:
        """Return existing run if idempotency key matches, enforce one active run, else insert."""
        _require_admin_scope(scope)
        with self._session_factory() as db, db.begin():
            existing_idem = db.scalars(
                select(DatasetRunORM).where(DatasetRunORM.idempotency_key == run.idempotency_key)
            ).first()
            if existing_idem is not None:
                if existing_idem.status not in {
                    str(DatasetRunStatus.CANCELLED),
                    str(DatasetRunStatus.FAILED),
                }:
                    return _to_run(existing_idem), True
                existing_idem.idempotency_key = f"superseded:{existing_idem.run_id}"
                db.flush()

            active = db.scalars(
                select(DatasetRunORM).where(
                    DatasetRunORM.dataset_id == run.dataset_id,
                    DatasetRunORM.status.in_(
                        [str(DatasetRunStatus.QUEUED), str(DatasetRunStatus.RUNNING)]
                    ),
                )
            ).first()
            if active is not None:
                raise ActiveRunConflictError(
                    f"Dataset '{run.dataset_id}' already has active run '{active.run_id}'."
                )

            db.add(
                DatasetRunORM(
                    run_id=run.run_id,
                    dataset_id=run.dataset_id,
                    idempotency_key=run.idempotency_key,
                    config_name=run.config_name,
                    config_hash=run.config_hash,
                    code_version=run.code_version,
                    as_of_from=run.as_of_from,
                    as_of_to=run.as_of_to,
                    status=str(run.status),
                    progress=run.progress,
                    started_at=run.started_at,
                    finished_at=run.finished_at,
                    result_hash=run.result_hash,
                    report_path=run.report_path,
                    accuracy_status=run.accuracy_status,
                    precision_at_20=run.precision_at_20,
                    summary_json=dict(run.summary),
                    created_by=run.created_by,
                    created_at=run.created_at,
                )
            )
            return run, False

    def update_run_state(
        self,
        scope: Scope,
        *,
        run_id: str,
        status: DatasetRunStatus | None = None,
        progress: float | None = None,
        finished_at: datetime | None = None,
        result_hash: str | None = None,
        report_path: str | None = None,
        accuracy_status: str | None = None,
        precision_at_20: float | None = None,
        summary: dict[str, Any] | None = None,
    ) -> DatasetRunRecord | None:
        """Update status, progress, hashes, and metrics on an existing run."""
        _require_admin_scope(scope)
        with self._session_factory() as db, db.begin():
            row = db.get(DatasetRunORM, run_id)
            if row is None:
                return None
            if status is not None:
                row.status = str(status)
            if progress is not None:
                row.progress = float(progress)
            if finished_at is not None:
                row.finished_at = finished_at
            if result_hash is not None:
                row.result_hash = result_hash
            if report_path is not None:
                row.report_path = report_path
            if accuracy_status is not None:
                row.accuracy_status = accuracy_status
            if precision_at_20 is not None:
                row.precision_at_20 = precision_at_20
            if summary is not None:
                row.summary_json = dict(summary)
            return _to_run(row)

    def save_run_store_results(
        self,
        scope: Scope,
        *,
        run_id: str,
        store_id: str,
        progress: float,
        summary: dict[str, Any],
        results: Sequence[DatasetRunResultItem],
    ) -> None:
        """Atomically persist one store's run results and advance progress checkpoint."""
        _require_admin_scope(scope)
        with self._session_factory() as db, db.begin():
            db.execute(
                delete(DatasetRunResultORM).where(
                    DatasetRunResultORM.run_id == run_id,
                    DatasetRunResultORM.store_id == store_id,
                )
            )
            for item in results:
                db.add(
                    DatasetRunResultORM(
                        result_id=item.result_id,
                        run_id=item.run_id,
                        result_date=item.result_date,
                        store_id=item.store_id,
                        sku_id=item.sku_id,
                        rank=item.rank,
                        score=item.score,
                        predicted_type=item.predicted_type,
                        reason=item.reason,
                        evidence_status=item.evidence_status,
                        evidence_json=dict(item.evidence),
                    )
                )
            run_row = db.get(DatasetRunORM, run_id)
            if run_row is not None:
                run_row.progress = float(progress)
                run_row.summary_json = dict(summary)

    def list_run_results(
        self,
        scope: Scope,
        *,
        run_id: str,
        result_date: date | None = None,
        store_id: str | None = None,
        limit: int = 200,
        offset: int = 0,
    ) -> list[DatasetRunResultItem]:
        """List paginated results for `run_id`, optionally filtered by date and store."""
        _require_admin_scope(scope)
        with self._session_factory() as db:
            stmt = select(DatasetRunResultORM).where(DatasetRunResultORM.run_id == run_id)
            if result_date is not None:
                stmt = stmt.where(DatasetRunResultORM.result_date == result_date)
            if store_id is not None:
                stmt = stmt.where(DatasetRunResultORM.store_id == store_id)
            stmt = (
                stmt.order_by(
                    DatasetRunResultORM.result_date.asc(),
                    DatasetRunResultORM.store_id.asc(),
                    DatasetRunResultORM.rank.asc(),
                )
                .offset(offset)
                .limit(limit)
            )
            return [_to_result(r) for r in db.scalars(stmt).all()]

    def list_all_run_results(
        self,
        scope: Scope,
        *,
        run_id: str,
    ) -> list[DatasetRunResultItem]:
        """Return all ordered rows for `run_id` for deterministic hashing and evaluation."""
        _require_admin_scope(scope)
        with self._session_factory() as db:
            stmt = (
                select(DatasetRunResultORM)
                .where(DatasetRunResultORM.run_id == run_id)
                .order_by(
                    DatasetRunResultORM.result_date.asc(),
                    DatasetRunResultORM.store_id.asc(),
                    DatasetRunResultORM.rank.asc(),
                    DatasetRunResultORM.sku_id.asc(),
                )
            )
            return [_to_result(r) for r in db.scalars(stmt).all()]

    def cancel_run(
        self,
        scope: Scope,
        *,
        run_id: str,
        finished_at: datetime,
    ) -> DatasetRunRecord | None:
        """Mark a queued or running run as cancelled cleanly."""
        _require_admin_scope(scope)
        with self._session_factory() as db, db.begin():
            row = db.get(DatasetRunORM, run_id)
            if row is None:
                return None
            if row.status in {str(DatasetRunStatus.QUEUED), str(DatasetRunStatus.RUNNING)}:
                row.status = str(DatasetRunStatus.CANCELLED)
                row.finished_at = finished_at
            return _to_run(row)
