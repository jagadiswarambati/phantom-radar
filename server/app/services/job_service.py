"""Idempotent, resumable job orchestration service for detection runs."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime
from pathlib import Path

from engine.config import EngineConfig
from sqlalchemy.orm import Session, sessionmaker

from app.domain.models import JobRun, JobStatus, SourceKind
from app.repositories.base import StoreLockBusyError
from app.repositories.sqlite import SQLAlchemyAuditRepository, SQLAlchemySystemMetadataRepository
from app.security.audit import append_audit_event
from app.services.detection_service import (
    DetectionRunOutcome,
    JobTimeoutError,
    run_incremental_detection,
)

__all__ = [
    "DetectionRunOutcome",
    "JobService",
    "JobTimeoutError",
    "StoreLockBusyError",
]


class JobService:
    """Coordinates background/synchronous detection jobs with locks, checkpoints, and timeouts."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._sf = session_factory
        self._meta = SQLAlchemySystemMetadataRepository(session_factory)
        self._audit = SQLAlchemyAuditRepository(session_factory)

    def create_or_reuse_detect_job(
        self,
        *,
        actor_user_id: str | None,
        use_sample: bool,
        target_date: date | None = None,
        store_id: str | None = None,
        timeout_seconds: float = 120.0,
        idempotency_key: str | None = None,
    ) -> tuple[JobRun, bool]:
        """Allocate a `JobRun` row or return an existing row when `idempotency_key` matches."""
        if idempotency_key is not None:
            existing = self._meta.get_job_by_idempotency_key(idempotency_key)
            if existing is not None:
                return existing, True

        now = datetime.now(UTC)
        source_guess = SourceKind.SYNTHETIC if use_sample else SourceKind.REAL
        job = JobRun(
            job_id=f"job_{uuid.uuid4().hex[:16]}",
            job_type="detect",
            idempotency_key=idempotency_key or f"detect_{uuid.uuid4().hex[:16]}",
            status=JobStatus.PENDING,
            params={
                "use_sample": use_sample,
                "target_date": target_date.isoformat() if target_date is not None else None,
                "only_store_id": store_id,
                "timeout_seconds": timeout_seconds,
            },
            checkpoint={
                "stores_completed": [],
                "stores_skipped": [],
                "candidates_written": 0,
                "chart_points_written": 0,
                "target_dates": [],
            },
            error_message=None,
            actor_user_id=actor_user_id,
            source=source_guess,
            started_at=now,
            updated_at=now,
            finished_at=None,
        )
        saved = self._meta.upsert_job_run(job)
        return saved, False

    def execute_detect_job(
        self,
        *,
        job_id: str,
        parquet_dir: Path,
        samples_dir: Path,
        use_sample: bool,
        target_date: date | None = None,
        store_id: str | None = None,
        timeout_seconds: float | None = 120.0,
        lock_ttl_seconds: int = 120,
        actor_user_id: str | None = None,
        config: EngineConfig | None = None,
    ) -> DetectionRunOutcome:
        """Run a previously created or resumed detection job and record an audit event."""
        outcome = run_incremental_detection(
            self._sf,
            parquet_dir=parquet_dir,
            samples_dir=samples_dir,
            use_sample=use_sample,
            target_date=target_date,
            only_store_id=store_id,
            config=config,
            actor_user_id=actor_user_id,
            job_id=job_id,
            lock_ttl_seconds=lock_ttl_seconds,
            timeout_seconds=timeout_seconds,
        )
        append_audit_event(
            self._audit,
            actor_user_id=actor_user_id,
            action="admin.detect_triggered",
            target_type="job_run",
            target_id=outcome.job_id,
            details={
                "source": str(outcome.source),
                "status": str(outcome.status),
                "candidates_written": outcome.candidates_written,
                "chart_points_written": outcome.chart_points_written,
                "stores_completed": len(outcome.stores_completed),
                "stores_skipped": len(outcome.stores_skipped),
            },
            source=outcome.source,
        )
        return outcome

    def run_detect_background_safe(
        self,
        *,
        job_id: str,
        parquet_dir: Path,
        samples_dir: Path,
        use_sample: bool,
        target_date: date | None = None,
        store_id: str | None = None,
        timeout_seconds: float | None = 120.0,
        lock_ttl_seconds: int = 120,
        actor_user_id: str | None = None,
    ) -> None:
        """Background-task wrapper that converts operational errors into persisted job states."""
        try:
            self.execute_detect_job(
                job_id=job_id,
                parquet_dir=parquet_dir,
                samples_dir=samples_dir,
                use_sample=use_sample,
                target_date=target_date,
                store_id=store_id,
                timeout_seconds=timeout_seconds,
                lock_ttl_seconds=lock_ttl_seconds,
                actor_user_id=actor_user_id,
            )
        except (FileNotFoundError, ValueError) as exc:
            existing = self._meta.get_job_run(job_id)
            if existing is not None and existing.status not in {
                JobStatus.COMPLETED,
                JobStatus.TIMED_OUT,
            }:
                now = datetime.now(UTC)
                self._meta.upsert_job_run(
                    JobRun(
                        job_id=existing.job_id,
                        job_type=existing.job_type,
                        idempotency_key=existing.idempotency_key,
                        status=JobStatus.FAILED,
                        params=existing.params,
                        checkpoint=existing.checkpoint,
                        error_message=f"{type(exc).__name__}: {str(exc)[:400]}",
                        actor_user_id=existing.actor_user_id,
                        source=existing.source,
                        started_at=existing.started_at,
                        updated_at=now,
                        finished_at=now,
                    )
                )
        except (JobTimeoutError, StoreLockBusyError):
            # Already persisted to `job_runs` inside `run_incremental_detection`.
            return

    def list_jobs(self, *, limit: int = 50, offset: int = 0) -> list[JobRun]:
        """List newest operational job runs without exposing secrets."""
        return self._meta.list_job_runs(limit=limit, offset=offset)

    def get_job(self, job_id: str) -> JobRun | None:
        """Fetch one persisted job status & checkpoint by id."""
        return self._meta.get_job_run(job_id)
