"""Admin-only service orchestration for users, invites, uploads, config, audit, and detection."""

from __future__ import annotations

import tempfile
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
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
    QuarantineRow,
    SourceKind,
    User,
)
from app.repositories.reports import ReportRepository
from app.repositories.sqlite import (
    SQLAlchemyAuditRepository,
    SQLAlchemyAuthRepository,
    SQLAlchemySystemMetadataRepository,
)
from app.security.audit import AuditVerificationResult, append_audit_event, verify_audit_chain
from app.services.detection_service import run_detection_batch
from app.services.ingest import IngestOutcome, ingest_file


@dataclass(frozen=True)
class DataHealthResult:
    """Operational table counts, latest ingest status, and artifact presence flags."""

    table_counts: dict[str, int]
    latest_ingest: IngestRun | None
    audit_chain_valid: bool
    artifacts_present: dict[str, bool]


class AdminService:
    """Coordinates privileged admin reads, safe uploads, config versions, and detection runs."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._sf = session_factory
        self._auth = SQLAlchemyAuthRepository(session_factory)
        self._meta = SQLAlchemySystemMetadataRepository(session_factory)
        self._audit = SQLAlchemyAuditRepository(session_factory)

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

    def run_detect_now(
        self,
        *,
        actor_user_id: str,
        parquet_dir: Path,
        samples_dir: Path,
        use_sample: bool = True,
    ) -> tuple[SourceKind, int]:
        """Trigger detection batch safely, persist candidates, and record an audit event."""
        source_kind, candidates = run_detection_batch(
            self._sf,
            parquet_dir=parquet_dir,
            samples_dir=samples_dir,
            use_sample=use_sample,
        )
        append_audit_event(
            self._audit,
            actor_user_id=actor_user_id,
            action="admin.detect_triggered",
            target_type="detection_run",
            target_id=f"det_{datetime.now(UTC).strftime('%Y%m%dT%H%M%SZ')}",
            details={"source": str(source_kind), "candidates_written": len(candidates)},
            source=source_kind,
        )
        return source_kind, len(candidates)
