"""Admin-only service orchestration for users, invites, uploads, config, audit, and detection."""

from __future__ import annotations

import tempfile
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session, sessionmaker

from app.domain.models import (
    AccessRequest,
    AccessRequestStatus,
    AuditEntry,
    ConfigVersion,
    IngestRun,
    Invite,
    JobRun,
    QuarantineRow,
    SourceKind,
    User,
)
from app.logging import HealthMetrics, HealthMetricsSnapshot, JobDurationSnapshot
from app.repositories.reports import ReportRepository
from app.repositories.sqlite import (
    SQLAlchemyAuditRepository,
    SQLAlchemyAuthRepository,
    SQLAlchemySystemMetadataRepository,
)
from app.security.audit import AuditVerificationResult, append_audit_event, verify_audit_chain
from app.services.detection_service import DetectionRunOutcome
from app.services.ingest import IngestOutcome, ingest_file
from app.services.job_service import JobService


@dataclass(frozen=True)
class DataHealthResult:
    """Operational table counts, latest ingest status, and artifact presence flags."""

    table_counts: dict[str, int]
    latest_ingest: IngestRun | None
    audit_chain_valid: bool
    artifacts_present: dict[str, bool]


@dataclass(frozen=True)
class JobDurationMetrics:
    """Summary statistics for executed job durations in milliseconds."""

    count: int
    total_ms: float
    avg_ms: float
    max_ms: float
    last_ms: float | None


@dataclass(frozen=True)
class QuarantineMetrics:
    """Aggregated quarantine rate across persisted ingest runs."""

    overall_rate: float
    latest_rate: float | None
    total_rows_in: int
    total_rows_quarantined: int
    ingest_runs_count: int


@dataclass(frozen=True)
class OperationalHealthResult:
    """Aggregated non-secret health telemetry for `GET /v1/admin/health`."""

    requests: int
    failures: int
    auth_failures: int
    job_durations: JobDurationMetrics
    quarantine_rate: QuarantineMetrics


class AdminService:
    """Coordinates privileged admin reads, safe uploads, config versions, and detection runs."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._sf = session_factory
        self._auth = SQLAlchemyAuthRepository(session_factory)
        self._meta = SQLAlchemySystemMetadataRepository(session_factory)
        self._audit = SQLAlchemyAuditRepository(session_factory)
        self._jobs = JobService(session_factory)

    def list_users(self, *, limit: int = 50, offset: int = 0) -> list[tuple[User, tuple[str, ...]]]:
        """Return paginated users with server-side store scopes (never password hashes)."""
        return self._auth.list_users(limit=limit, offset=offset)

    def list_invites(self, *, limit: int = 50, offset: int = 0) -> list[Invite]:
        """Return paginated invites (invite codes stay hashed and unexposed)."""
        return self._auth.list_invites(limit=limit, offset=offset)

    def list_access_requests(
        self,
        *,
        status: AccessRequestStatus | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[AccessRequest]:
        """Return paginated access requests."""
        return self._auth.list_access_requests(status=status, limit=limit, offset=offset)

    def list_ingest_runs(self, *, limit: int = 50, offset: int = 0) -> list[IngestRun]:
        """Return paginated ingest run history."""
        return self._meta.list_ingest_runs(limit=limit, offset=offset)

    def list_quarantine_rows(
        self, *, run_id: str, limit: int = 100, offset: int = 0
    ) -> list[QuarantineRow]:
        """Return quarantined row reasons/payloads for an ingest run."""
        return self._meta.list_quarantine_rows(run_id, limit=limit, offset=offset)

    def upload_raw_bytes(
        self,
        *,
        filename: str,
        content: bytes,
        actor_user_id: str,
        raw_store_dir: Path,
        parquet_dir: Path,
        reports_dir: Path,
        override_gates: bool = False,
        override_reason: str | None = None,
    ) -> IngestOutcome:
        """Persist raw upload to a temp path and execute safe, idempotent ingest pipeline."""
        safe_name = Path(filename or "upload.csv").name or "upload.csv"
        with tempfile.TemporaryDirectory(prefix="pr_upload_") as tmp_dir:
            staged = Path(tmp_dir) / safe_name
            staged.write_bytes(content)
            outcome = ingest_file(
                staged,
                metadata_repo=self._meta,
                audit_repo=self._audit,
                raw_store_dir=raw_store_dir,
                parquet_dir=parquet_dir,
                reports_dir=reports_dir,
                source_kind=SourceKind.REAL,
                admin_override=override_gates,
                override_actor_user_id=actor_user_id,
            )
        append_audit_event(
            self._audit,
            actor_user_id=actor_user_id,
            action="admin.upload_ingested",
            target_type="ingest_run",
            target_id=outcome.run_id,
            details={
                "status": outcome.status,
                "rows_in": outcome.rows_in,
                "rows_out": outcome.rows_out,
                "rows_quarantined": outcome.rows_quarantined,
                "file_sha256": outcome.file_sha256,
                "override_gates": override_gates,
                "override_reason": override_reason,
            },
            source=SourceKind.REAL,
        )
        return outcome

    def list_config_versions(self, *, limit: int = 50, offset: int = 0) -> list[ConfigVersion]:
        """Return saved engine config snapshots newest first."""
        return self._meta.list_config_versions(limit=limit, offset=offset)

    def create_config_version(
        self,
        *,
        payload: dict[str, Any],
        actor_user_id: str,
        source: SourceKind = SourceKind.REAL,
    ) -> ConfigVersion:
        """Persist a new monotonically versioned config snapshot and write an audit event."""
        latest = self._meta.get_latest_config()
        next_ver = 1 if latest is None else latest.version + 1
        record = ConfigVersion(
            config_id=f"cfg_{uuid.uuid4().hex[:16]}",
            version=next_ver,
            payload=dict(payload),
            created_by=actor_user_id,
            source=source,
            created_at=datetime.now(UTC),
        )
        saved = self._meta.save_config_version(record)
        append_audit_event(
            self._audit,
            actor_user_id=actor_user_id,
            action="admin.config_version_created",
            target_type="config_version",
            target_id=saved.config_id,
            details={"version": saved.version},
            source=source,
        )
        return saved

    def list_audit_entries(
        self, *, limit: int = 100, offset: int = 0
    ) -> tuple[list[AuditEntry], AuditVerificationResult]:
        """Return paginated audit log entries paired with chain integrity status."""
        entries = self._audit.list_entries(limit=limit, offset=offset)
        verification = verify_audit_chain(self._audit)
        return entries, verification

    def get_data_health(self, *, reports_dir: Path) -> DataHealthResult:
        """Return DB table counts, latest ingest summary, audit chain status, and artifact flags."""
        counts = self._meta.count_table_rows()
        runs = self._meta.list_ingest_runs(limit=1, offset=0)
        verification = verify_audit_chain(self._audit)
        reports = ReportRepository(reports_dir)
        artifacts = {
            "impact": reports.load_optional("impact.json") is not None,
            "dev_score": reports.load_optional("r1_dev_score.json") is not None,
            "learned_validation": (
                reports.load_optional("learned_ranker_validation.json") is not None
            ),
            "asof_check": reports.load_optional("asof_check.json") is not None,
            "backtest": reports.load_latest_backtest() is not None,
        }
        return DataHealthResult(
            table_counts=counts,
            latest_ingest=runs[0] if runs else None,
            audit_chain_valid=verification.is_valid,
            artifacts_present=artifacts,
        )

    def get_operational_health(
        self,
        *,
        health_metrics: HealthMetrics | None,
    ) -> OperationalHealthResult:
        """Compute request/failure/auth counters, job durations, and ingest quarantine rate."""
        snap = (
            health_metrics.snapshot()
            if health_metrics is not None
            else HealthMetricsSnapshot(
                requests=0,
                failures=0,
                auth_failures=0,
                job_durations=JobDurationSnapshot(
                    count=0,
                    total_ms=0.0,
                    avg_ms=0.0,
                    max_ms=0.0,
                    last_ms=None,
                ),
            )
        )
        in_mem_jobs = snap["job_durations"]
        db_jobs = self._meta.list_job_runs(limit=500, offset=0)
        persisted_durations = [
            max(0.0, (j.finished_at - j.started_at).total_seconds() * 1000.0)
            for j in db_jobs
            if j.finished_at is not None
        ]
        if in_mem_jobs["count"] > 0:
            job_summary = JobDurationMetrics(
                count=int(in_mem_jobs["count"]),
                total_ms=float(in_mem_jobs["total_ms"]),
                avg_ms=float(in_mem_jobs["avg_ms"]),
                max_ms=float(in_mem_jobs["max_ms"]),
                last_ms=in_mem_jobs["last_ms"],
            )
        elif persisted_durations:
            tot_ms = round(sum(persisted_durations), 2)
            cnt = len(persisted_durations)
            job_summary = JobDurationMetrics(
                count=cnt,
                total_ms=tot_ms,
                avg_ms=round(tot_ms / cnt, 2),
                max_ms=round(max(persisted_durations), 2),
                last_ms=round(persisted_durations[0], 2),
            )
        else:
            job_summary = JobDurationMetrics(
                count=0,
                total_ms=0.0,
                avg_ms=0.0,
                max_ms=0.0,
                last_ms=None,
            )

        ingest_runs = self._meta.list_ingest_runs(limit=500, offset=0)
        tot_in = sum(max(0, int(r.rows_in)) for r in ingest_runs)
        tot_q = sum(max(0, int(r.rows_quarantined)) for r in ingest_runs)
        overall_q = round(tot_q / tot_in, 6) if tot_in > 0 else 0.0
        latest_q: float | None = None
        if ingest_runs and ingest_runs[0].rows_in > 0:
            latest_q = round(ingest_runs[0].rows_quarantined / ingest_runs[0].rows_in, 6)

        return OperationalHealthResult(
            requests=int(snap["requests"]),
            failures=int(snap["failures"]),
            auth_failures=int(snap["auth_failures"]),
            job_durations=job_summary,
            quarantine_rate=QuarantineMetrics(
                overall_rate=overall_q,
                latest_rate=latest_q,
                total_rows_in=tot_in,
                total_rows_quarantined=tot_q,
                ingest_runs_count=len(ingest_runs),
            ),
        )

    def list_jobs(self, *, limit: int = 50, offset: int = 0) -> list[JobRun]:
        """List recent operational detection jobs without exposing secrets."""
        return self._jobs.list_jobs(limit=limit, offset=offset)

    def get_job(self, job_id: str) -> JobRun | None:
        """Fetch one job status and checkpoint record."""
        return self._jobs.get_job(job_id)

    def queue_detect_job(
        self,
        *,
        actor_user_id: str,
        use_sample: bool = True,
        target_date: date | None = None,
        store_id: str | None = None,
        timeout_seconds: float = 120.0,
        idempotency_key: str | None = None,
    ) -> tuple[JobRun, bool]:
        """Create or reuse a persisted job row for background execution."""
        job, reused = self._jobs.create_or_reuse_detect_job(
            actor_user_id=actor_user_id,
            use_sample=use_sample,
            target_date=target_date,
            store_id=store_id,
            timeout_seconds=timeout_seconds,
            idempotency_key=idempotency_key,
        )
        if not reused:
            append_audit_event(
                self._audit,
                actor_user_id=actor_user_id,
                action="admin.detect_queued",
                target_type="job_run",
                target_id=job.job_id,
                details={
                    "use_sample": use_sample,
                    "target_date": target_date.isoformat() if target_date is not None else None,
                    "store_id": store_id,
                    "timeout_seconds": timeout_seconds,
                },
                source=job.source,
            )
        return job, reused

    def run_detect_background_safe(
        self,
        *,
        job_id: str,
        parquet_dir: Path,
        samples_dir: Path,
        use_sample: bool = True,
        target_date: date | None = None,
        store_id: str | None = None,
        timeout_seconds: float = 120.0,
        actor_user_id: str | None = None,
    ) -> None:
        """Execute a queued detection job inside FastAPI BackgroundTasks cleanly."""
        self._jobs.run_detect_background_safe(
            job_id=job_id,
            parquet_dir=parquet_dir,
            samples_dir=samples_dir,
            use_sample=use_sample,
            target_date=target_date,
            store_id=store_id,
            timeout_seconds=timeout_seconds,
            actor_user_id=actor_user_id,
        )

    def run_detect_now(
        self,
        *,
        actor_user_id: str,
        parquet_dir: Path,
        samples_dir: Path,
        use_sample: bool = True,
        target_date: date | None = None,
        store_id: str | None = None,
        timeout_seconds: float = 120.0,
        idempotency_key: str | None = None,
    ) -> DetectionRunOutcome:
        """Trigger detection batch synchronously using store locks, checkpoints, and timeout."""
        job, _reused = self._jobs.create_or_reuse_detect_job(
            actor_user_id=actor_user_id,
            use_sample=use_sample,
            target_date=target_date,
            store_id=store_id,
            timeout_seconds=timeout_seconds,
            idempotency_key=idempotency_key,
        )
        return self._jobs.execute_detect_job(
            job_id=job.job_id,
            parquet_dir=parquet_dir,
            samples_dir=samples_dir,
            use_sample=use_sample,
            target_date=target_date,
            store_id=store_id,
            timeout_seconds=timeout_seconds,
            actor_user_id=actor_user_id,
        )
