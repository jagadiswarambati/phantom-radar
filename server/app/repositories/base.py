"""Repository Protocol definitions enforcing Scope on all store-scoped access."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, Protocol

from app.domain.models import (
    AccessRequest,
    AccessRequestStatus,
    AuditEntry,
    Candidate,
    ChartSeriesPoint,
    ConfigVersion,
    DatasetRecord,
    DatasetRunRecord,
    DatasetRunResultItem,
    DatasetRunStatus,
    DetectabilityRecord,
    FilterState,
    IngestRun,
    Invite,
    JobRun,
    PasswordResetToken,
    QuarantineRow,
    RecoveryTracking,
    ReorderSuggestion,
    SessionRecord,
    Sku,
    StockAdjustment,
    Store,
    StoreHealthWeekly,
    SystemicIssue,
    User,
    Verdict,
)
from app.domain.scope import Role, Scope


class ScopeError(PermissionError):
    """Raised when an operation targets a store outside the caller's Scope."""


class IdempotencyConflictError(ValueError):
    """Raised when an idempotency key is reused with mismatched request parameters."""


class EntityMissingError(LookupError):
    """Raised when a referenced store, SKU, or verdict does not exist."""


class StoreLockBusyError(RuntimeError):
    """Raised when another job currently holds an active lease lock for the target store."""


class ActiveRunConflictError(RuntimeError):
    """Raised when a dataset already has an active queued or running analysis run."""


@dataclass(frozen=True)
class AtomicVerdictOutcome:
    """Result persisted atomically by `record_verdict_atomic`."""

    verdict: Verdict
    stock_adjustment: StockAdjustment | None
    reorder_suggestion: ReorderSuggestion | None
    filter_state: FilterState | None
    audit_entries: tuple[AuditEntry, ...]
    idempotent_replay: bool
    effective_verdict_id: str | None = None
    superseded_by_conflict: bool = False


AuditHashCallback = Callable[..., str]


class StoreScopedRepository(Protocol):
    """Store-scoped data access interface. Every method requires a `Scope`."""

    def list_stores(self, scope: Scope) -> list[Store]: ...

    def get_store(self, scope: Scope, store_id: str) -> Store | None: ...

    def list_candidates(
        self,
        scope: Scope,
        *,
        candidate_date: date | None = None,
        store_id: str | None = None,
    ) -> list[Candidate]: ...

    def list_candidate_dates(
        self,
        scope: Scope,
        *,
        store_id: str | None = None,
    ) -> list[date]: ...

    def get_candidate(self, scope: Scope, candidate_id: str) -> Candidate | None: ...

    def list_verdicts(
        self,
        scope: Scope,
        *,
        store_id: str | None = None,
        sku_id: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Verdict]: ...

    def get_candidate_for_store(
        self,
        scope: Scope,
        *,
        store_id: str,
        candidate_id: str,
    ) -> Candidate | None: ...

    def record_verdict_atomic(
        self,
        scope: Scope,
        *,
        verdict: Verdict,
        build_phantom_closure: Callable[
            [FilterState | None],
            tuple[StockAdjustment, ReorderSuggestion, FilterState, dict[str, Any]],
        ]
        | None,
        compute_audit_hash_fn: AuditHashCallback,
        genesis_prev_hash: str,
    ) -> AtomicVerdictOutcome: ...

    def get_verdict(self, scope: Scope, verdict_id: str) -> Verdict | None: ...

    def list_active_verdicts(
        self,
        scope: Scope,
        *,
        store_id: str,
        up_to_date: date | None = None,
    ) -> list[Verdict]: ...

    def append_verdict(self, scope: Scope, verdict: Verdict) -> Verdict: ...

    def list_stock_adjustments(
        self,
        scope: Scope,
        *,
        store_id: str | None = None,
        limit: int = 200,
        offset: int = 0,
    ) -> list[StockAdjustment]: ...

    def save_stock_adjustment(
        self,
        scope: Scope,
        adjustment: StockAdjustment,
    ) -> StockAdjustment: ...

    def mark_stock_adjustment_reverted(
        self,
        scope: Scope,
        adjustment_id: str,
    ) -> StockAdjustment | None: ...

    def list_detectability(
        self,
        scope: Scope,
        *,
        store_id: str | None = None,
        blind_spots_only: bool = False,
        limit: int = 200,
        offset: int = 0,
    ) -> list[DetectabilityRecord]: ...

    def list_reorder_suggestions(
        self,
        scope: Scope,
        *,
        store_id: str | None = None,
        limit: int = 200,
        offset: int = 0,
    ) -> list[ReorderSuggestion]: ...

    def save_reorder_suggestion(
        self,
        scope: Scope,
        suggestion: ReorderSuggestion,
    ) -> ReorderSuggestion: ...

    def list_recovery_tracking(
        self,
        scope: Scope,
        *,
        store_id: str | None = None,
    ) -> list[RecoveryTracking]: ...

    def save_recovery_tracking(
        self,
        scope: Scope,
        record: RecoveryTracking,
    ) -> RecoveryTracking: ...

    def list_store_health_weekly(
        self,
        scope: Scope,
        *,
        store_id: str | None = None,
    ) -> list[StoreHealthWeekly]: ...

    def save_store_health_weekly(
        self,
        scope: Scope,
        record: StoreHealthWeekly,
    ) -> StoreHealthWeekly: ...

    def list_chart_series(
        self,
        scope: Scope,
        *,
        store_id: str,
        sku_id: str,
    ) -> list[ChartSeriesPoint]: ...

    def list_filter_states(
        self,
        scope: Scope,
        *,
        store_id: str | None = None,
    ) -> list[FilterState]: ...

    def save_filter_state(
        self,
        scope: Scope,
        state: FilterState,
    ) -> FilterState: ...


class AuditRepository(Protocol):
    """Append-only hash-chained audit repository (no update or delete)."""

    def append_entry(self, entry: AuditEntry) -> AuditEntry: ...

    def list_entries(self, *, limit: int = 100, offset: int = 0) -> list[AuditEntry]: ...

    def get_latest_entry(self) -> AuditEntry | None: ...


class AuthRepository(Protocol):
    """Authentication, session, invite, reset-token, and access-request repository."""

    def list_users(
        self, *, limit: int = 50, offset: int = 0
    ) -> list[tuple[User, tuple[str, ...]]]: ...

    def list_invites(self, *, limit: int = 50, offset: int = 0) -> list[Invite]: ...

    def list_access_requests(
        self,
        *,
        status: AccessRequestStatus | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[AccessRequest]: ...

    def get_user_by_id(self, user_id: str) -> User | None: ...

    def get_user_by_username(self, username: str) -> User | None: ...

    def get_user_store_ids(self, user_id: str) -> frozenset[str]: ...

    def create_user(self, user: User, store_ids: tuple[str, ...]) -> User: ...

    def set_user_password_hash(self, user_id: str, *, new_password_hash: str) -> None: ...

    def create_session(self, session: SessionRecord) -> SessionRecord: ...

    def get_session_by_hash(self, session_hash: str) -> SessionRecord | None: ...

    def touch_session_idle(self, session_hash: str, *, idle_expires_at: datetime) -> None: ...

    def revoke_session(self, session_hash: str) -> None: ...

    def revoke_user_sessions(self, user_id: str) -> None: ...

    def create_invite(self, invite: Invite) -> Invite: ...

    def get_invite_by_code_hash(self, code_hash: str) -> Invite | None: ...

    def mark_invite_used(self, invite_id: str, *, used_at: datetime) -> bool: ...

    def create_access_request(self, request: AccessRequest) -> AccessRequest: ...

    def get_access_request(self, request_id: str) -> AccessRequest | None: ...

    def resolve_access_request(
        self,
        request_id: str,
        *,
        status: AccessRequestStatus,
        assigned_role: Role | None,
        assigned_store_ids: tuple[str, ...],
        reviewed_by: str,
        reviewed_at: datetime,
    ) -> AccessRequest | None: ...

    def create_password_reset(self, token: PasswordResetToken) -> PasswordResetToken: ...

    def get_password_reset_by_hash(self, token_hash: str) -> PasswordResetToken | None: ...

    def consume_password_reset(self, reset_id: str, *, used_at: datetime) -> bool: ...


class SystemMetadataRepository(Protocol):
    """Non-store-scoped catalog, systemic aggregate, config, and ingest metadata."""

    def ping(self) -> bool: ...

    def count_table_rows(self) -> dict[str, int]: ...

    def list_skus_by_ids(self, sku_ids: Sequence[str]) -> dict[str, Sku]: ...

    def list_skus(self) -> list[Sku]: ...

    def list_systemic_issues(
        self,
        *,
        issue_date: date | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[SystemicIssue]: ...

    def get_latest_config(self) -> ConfigVersion | None: ...

    def list_config_versions(self, *, limit: int = 50, offset: int = 0) -> list[ConfigVersion]: ...

    def list_ingest_runs(self, *, limit: int = 50, offset: int = 0) -> list[IngestRun]: ...

    def list_quarantine_rows(
        self, run_id: str, *, limit: int = 200, offset: int = 0
    ) -> list[QuarantineRow]: ...

    def get_completed_ingest_by_sha256(self, file_sha256: str) -> IngestRun | None: ...

    def record_ingest_run(
        self,
        run: IngestRun,
        quarantine_rows: list[QuarantineRow],
    ) -> IngestRun: ...

    def upsert_stores_and_skus(
        self,
        stores: list[Store],
        skus: list[Sku],
    ) -> None: ...

    def save_config_version(self, config: ConfigVersion) -> ConfigVersion: ...

    def list_all_store_ids(self) -> tuple[str, ...]: ...

    def list_store_formats(self) -> dict[str, str]: ...

    def replace_candidates_for_source(
        self,
        source: str,
        candidates: list[Candidate],
    ) -> int: ...

    def replace_filter_states_for_source(
        self,
        source: str,
        states: list[FilterState],
    ) -> int: ...

    def replace_systemic_issues_for_source(
        self,
        source: str,
        issues: list[SystemicIssue],
    ) -> int: ...

    def replace_detectability_for_source(
        self,
        source: str,
        records: list[DetectabilityRecord],
    ) -> int: ...

    def upsert_job_run(self, job: JobRun) -> JobRun: ...

    def get_job_run(self, job_id: str) -> JobRun | None: ...

    def get_job_by_idempotency_key(self, idempotency_key: str) -> JobRun | None: ...

    def list_job_runs(self, *, limit: int = 50, offset: int = 0) -> list[JobRun]: ...

    def acquire_store_lock(
        self,
        *,
        store_id: str,
        lock_owner: str,
        now: datetime,
        ttl_seconds: int,
    ) -> bool: ...

    def release_store_lock(self, *, store_id: str, lock_owner: str) -> None: ...

    def save_store_detection_step(
        self,
        *,
        store_id: str,
        source: str,
        target_dates: Sequence[date],
        candidates: Sequence[Candidate],
        chart_points: Sequence[ChartSeriesPoint],
        filter_states: Sequence[FilterState],
        detectability_records: Sequence[DetectabilityRecord],
    ) -> None: ...


class DatasetRepository(Protocol):
    """Scoped persistence interface for uploaded dataset versions and pure engine runs."""

    def get_dataset_by_sha256(self, scope: Scope, sha256: str) -> DatasetRecord | None: ...

    def get_dataset(self, scope: Scope, dataset_id: str) -> DatasetRecord | None: ...

    def list_datasets(
        self, scope: Scope, *, limit: int = 50, offset: int = 0
    ) -> list[DatasetRecord]: ...

    def upsert_dataset(self, scope: Scope, dataset: DatasetRecord) -> DatasetRecord: ...

    def get_run_by_idempotency_key(
        self, scope: Scope, idempotency_key: str
    ) -> DatasetRunRecord | None: ...

    def get_run(self, scope: Scope, run_id: str) -> DatasetRunRecord | None: ...

    def list_runs_for_dataset(
        self,
        scope: Scope,
        *,
        dataset_id: str,
        limit: int = 50,
        offset: int = 0,
    ) -> list[DatasetRunRecord]: ...

    def create_run_if_idle(
        self, scope: Scope, run: DatasetRunRecord
    ) -> tuple[DatasetRunRecord, bool]: ...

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
    ) -> DatasetRunRecord | None: ...

    def save_run_store_results(
        self,
        scope: Scope,
        *,
        run_id: str,
        store_id: str,
        progress: float,
        summary: dict[str, Any],
        results: Sequence[DatasetRunResultItem],
    ) -> None: ...

    def list_run_results(
        self,
        scope: Scope,
        *,
        run_id: str,
        result_date: date | None = None,
        store_id: str | None = None,
        limit: int = 200,
        offset: int = 0,
    ) -> list[DatasetRunResultItem]: ...

    def list_all_run_results(
        self,
        scope: Scope,
        *,
        run_id: str,
    ) -> list[DatasetRunResultItem]: ...

    def cancel_run(
        self, scope: Scope, *, run_id: str, finished_at: datetime
    ) -> DatasetRunRecord | None: ...
