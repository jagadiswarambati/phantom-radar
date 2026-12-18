"""Integration tests for Prompt 13: idempotent jobs, recovery, locks, and 3-day feedback."""

from __future__ import annotations

import csv
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import numpy as np
import pytest
from alembic import command
from alembic.config import Config
from app.domain.models import (
    JobStatus,
    Sku,
    SourceKind,
    Store,
    User,
    VerdictReasonCode,
)
from app.domain.scope import Role, Scope
from app.main import create_app
from app.repositories.base import StoreLockBusyError
from app.repositories.sqlite import (
    SQLAlchemyAuditRepository,
    SQLAlchemyAuthRepository,
    SQLAlchemyStoreRepository,
    SQLAlchemySystemMetadataRepository,
    create_session_factory,
)
from app.security.audit import verify_audit_chain
from app.security.passwords import hash_password
from app.services.closure_service import ClosureService, resolve_effective_verdicts
from app.services.detection_service import JobTimeoutError, run_incremental_detection
from app.settings import Settings
from cli.detect import run_detect_cli
from cli.ingest import run_ingest_cli
from fastapi.testclient import TestClient

CSRF_HEADERS = {
    "Origin": "http://localhost:3000",
    "X-Requested-With": "XMLHttpRequest",
}


def _setup_synthetic_workspace(
    tmp_path: Path,
    *,
    db_name: str = "jobs.db",
) -> tuple[str, Path, Path, Path, Path]:
    tmp_path.mkdir(parents=True, exist_ok=True)
    db_path = tmp_path / db_name
    db_url = f"sqlite:///{db_path.as_posix()}"
    server_dir = Path(__file__).resolve().parents[2]
    cfg = Config(str(server_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(server_dir / "migrations"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(cfg, "head")

    raw_store_dir = tmp_path / "raw_store"
    parquet_dir = tmp_path / "parquet"
    reports_dir = tmp_path / "reports"
    samples_dir = server_dir.parent / "data" / "samples"
    for d in (raw_store_dir, parquet_dir, reports_dir):
        d.mkdir(parents=True, exist_ok=True)

    sf = create_session_factory(db_url)
    meta = SQLAlchemySystemMetadataRepository(sf)
    now = datetime(2026, 9, 10, 8, 0, tzinfo=UTC)
    stores = [
        Store(
            store_id="S001",
            name="Synthetic North Market",
            store_format="Market",
            region="North",
            timezone="Asia/Kolkata",
            source=SourceKind.SYNTHETIC,
            created_at=now,
        ),
        Store(
            store_id="S002",
            name="Synthetic South Hyper",
            store_format="Hyper",
            region="South",
            timezone="Asia/Kolkata",
            source=SourceKind.SYNTHETIC,
            created_at=now,
        ),
    ]
    skus = [
        Sku(
            sku_id=f"SKU{i:03d}",
            name=f"Synthetic Item {i:03d}",
            category="Staples" if i % 2 == 0 else "Beverages",
            unit_price=100.0 + i,
            unit_margin=20.0 + (i % 5),
            source=SourceKind.SYNTHETIC,
            created_at=now,
        )
        for i in range(1, 26)
    ]
    meta.upsert_stores_and_skus(stores, skus)
    return db_url, raw_store_dir, parquet_dir, reports_dir, samples_dir


def _write_synthetic_csv(
    csv_path: Path,
    *,
    dates: list[date],
    stores: list[str],
    skus: list[str],
    phantom_skus: dict[str, date],
    seed: int = 42,
) -> None:
    rng = np.random.default_rng(seed)
    with csv_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["date", "store_id", "sku_id", "units_sold", "on_hand", "on_promo"])
        for d in dates:
            for sid in stores:
                for idx, kid in enumerate(skus):
                    onset = phantom_skus.get(kid)
                    if onset is not None and d >= onset:
                        sold = 0
                        on_hand = 8
                    else:
                        lam = 4.0 if idx < 5 else 2.2
                        tail_start = dates[-min(3, len(dates))]
                        sold = int(max(1 if idx < 5 and d >= tail_start else 0, rng.poisson(lam)))
                        on_hand = int(rng.integers(4, 24))
                    writer.writerow([d.isoformat(), sid, kid, sold, on_hand, 0])


def test_detect_twice_is_identical_and_mid_run_recovery(tmp_path: Path) -> None:
    """Running detect twice yields identical output; interrupting after S001 recovers cleanly."""
    # Baseline full uninterrupted workspace
    db_a, raw_a, pq_a, rep_a, samp_a = _setup_synthetic_workspace(
        tmp_path / "run_a", db_name="a.db"
    )
    db_b, raw_b, pq_b, rep_b, samp_b = _setup_synthetic_workspace(
        tmp_path / "run_b", db_name="b.db"
    )

    start = date(2026, 8, 12)
    d1 = date(2026, 9, 10)
    dates = [start + timedelta(days=i) for i in range((d1 - start).days + 1)]
    skus = [f"SKU{i:03d}" for i in range(1, 26)]
    phantom_map = {
        "SKU001": date(2026, 9, 2),
        "SKU002": date(2026, 9, 4),
        "SKU003": date(2026, 9, 5),
    }
    raw_csv = tmp_path / "history_d1.csv"
    _write_synthetic_csv(
        raw_csv,
        dates=dates,
        stores=["S001", "S002"],
        skus=skus,
        phantom_skus=phantom_map,
    )

    ing1 = run_ingest_cli(
        file_path=raw_csv,
        database_url=db_a,
        raw_store_dir=raw_a,
        parquet_dir=pq_a,
        reports_dir=rep_a,
        source_kind=SourceKind.SYNTHETIC,
    )
    assert ing1.status == "completed"
    # Re-running ingest on exact same file must be idempotent
    ing1_again = run_ingest_cli(
        file_path=raw_csv,
        database_url=db_a,
        raw_store_dir=raw_a,
        parquet_dir=pq_a,
        reports_dir=rep_a,
        source_kind=SourceKind.SYNTHETIC,
    )
    assert ing1_again.status == "skipped_idempotent"

    run_ingest_cli(
        file_path=raw_csv,
        database_url=db_b,
        raw_store_dir=raw_b,
        parquet_dir=pq_b,
        reports_dir=rep_b,
        source_kind=SourceKind.SYNTHETIC,
    )

    # Run A: first detect on D1, then second detect on D1
    out1 = run_detect_cli(
        database_url=db_a,
        parquet_dir=pq_a,
        samples_dir=samp_a,
        target_date=d1,
    )
    assert out1.status == JobStatus.COMPLETED
    assert out1.candidates_written > 0
    assert out1.chart_points_written > 0
    assert out1.stores_completed == ("S001", "S002")

    sf_a = create_session_factory(db_a)
    store_repo_a = SQLAlchemyStoreRepository(sf_a)
    both_scope = Scope(user_id="t", role=Role.ADMIN, allowed_store_ids=frozenset({"S001", "S002"}))
    cands_1 = [
        (c.candidate_id, c.store_id, c.sku_id, round(c.score, 6), c.reason)
        for c in store_repo_a.list_candidates(both_scope, candidate_date=d1)
    ]
    series_1 = [
        (pt.point_id, pt.series_date, pt.sku_id, pt.units_sold, pt.on_hand, pt.suspicion_score)
        for pt in store_repo_a.list_chart_series(both_scope, store_id="S001", sku_id="SKU001")
    ]
    assert len(series_1) > 5

    out2 = run_detect_cli(
        database_url=db_a,
        parquet_dir=pq_a,
        samples_dir=samp_a,
        target_date=d1,
    )
    assert out2.stores_skipped == ("S001", "S002")
    assert out2.candidates_written == 0
    cands_2 = [
        (c.candidate_id, c.store_id, c.sku_id, round(c.score, 6), c.reason)
        for c in store_repo_a.list_candidates(both_scope, candidate_date=d1)
    ]
    series_2 = [
        (pt.point_id, pt.series_date, pt.sku_id, pt.units_sold, pt.on_hand, pt.suspicion_score)
        for pt in store_repo_a.list_chart_series(both_scope, store_id="S001", sku_id="SKU001")
    ]
    assert cands_1 == cands_2
    assert series_1 == series_2

    # Run B: interrupt immediately after S001 commits, then resume cleanly
    sf_b = create_session_factory(db_b)
    meta_b = SQLAlchemySystemMetadataRepository(sf_b)

    def _crash_after_s001(committed_store: str) -> None:
        if committed_store == "S001":
            raise RuntimeError("Simulated worker crash after S001")

    with pytest.raises(RuntimeError, match="Simulated worker crash"):
        run_incremental_detection(
            sf_b,
            parquet_dir=pq_b,
            samples_dir=samp_b,
            use_sample=False,
            target_date=d1,
            idempotency_key="job-interrupt-001",
            on_store_committed=_crash_after_s001,
        )

    interrupted = meta_b.get_job_by_idempotency_key("job-interrupt-001")
    assert interrupted is not None
    assert interrupted.status == JobStatus.INTERRUPTED
    assert interrupted.checkpoint["stores_completed"] == ["S001"]

    resumed = run_incremental_detection(
        sf_b,
        parquet_dir=pq_b,
        samples_dir=samp_b,
        use_sample=False,
        target_date=d1,
        idempotency_key="job-interrupt-001",
    )
    assert resumed.status == JobStatus.COMPLETED
    assert resumed.stores_completed == ("S001", "S002")

    store_repo_b = SQLAlchemyStoreRepository(sf_b)
    cands_b = [
        (c.candidate_id, c.store_id, c.sku_id, round(c.score, 6), c.reason)
        for c in store_repo_b.list_candidates(both_scope, candidate_date=d1)
    ]
    series_b = [
        (pt.point_id, pt.series_date, pt.sku_id, pt.units_sold, pt.on_hand, pt.suspicion_score)
        for pt in store_repo_b.list_chart_series(both_scope, store_id="S001", sku_id="SKU001")
    ]
    assert cands_b == cands_1
    assert series_b == series_1


def test_store_lock_timeout_and_admin_background_run_now(tmp_path: Path) -> None:
    """Per-store lock prevents concurrency, timeout triggers cleanly, background works."""
    db_url, _raw, _pq, _rep, samples_dir = _setup_synthetic_workspace(tmp_path, db_name="locks.db")
    sf = create_session_factory(db_url)
    meta = SQLAlchemySystemMetadataRepository(sf)
    sample_stores = SQLAlchemySystemMetadataRepository(sf)
    del sample_stores

    # Pre-seed lock on S001 to verify concurrent store lock contention
    now = datetime.now(UTC)
    assert meta.acquire_store_lock(
        store_id="S001",
        lock_owner="worker_other",
        now=now,
        ttl_seconds=300,
    )

    with pytest.raises(StoreLockBusyError):
        run_incremental_detection(
            sf,
            parquet_dir=tmp_path / "parquet",
            samples_dir=samples_dir,
            use_sample=True,
            idempotency_key="lock-test-1",
        )
    meta.release_store_lock(store_id="S001", lock_owner="worker_other")

    # Timeout before starting first store marks TIMED_OUT cleanly & stores no secrets
    with pytest.raises(JobTimeoutError):
        run_incremental_detection(
            sf,
            parquet_dir=tmp_path / "parquet",
            samples_dir=samples_dir,
            use_sample=True,
            timeout_seconds=-0.01,
            idempotency_key="timeout-test-1",
        )
    t_job = meta.get_job_by_idempotency_key("timeout-test-1")
    assert t_job is not None
    assert t_job.status == JobStatus.TIMED_OUT

    # Admin background run-detect-now + GET /v1/admin/jobs/{job_id}
    secret = "job-test-super-secret-value-over-32-chars-ok"
    auth_repo = SQLAlchemyAuthRepository(sf)
    auth_repo.create_user(
        User(
            user_id="usr_job_admin",
            username="job_admin",
            password_hash=hash_password("Job!Admin#Password123"),
            role=Role.ADMIN,
            is_active=True,
            source=SourceKind.SYNTHETIC,
            created_at=now,
        ),
        store_ids=("S001", "S002"),
    )
    settings = Settings.model_validate(
        {
            "APP_ENV": "test",
            "DEBUG": "false",
            "UVICORN_RELOAD": "false",
            "DATABASE_URL": db_url,
            "SESSION_SECRET": secret,
            "ALLOWED_ORIGINS": "http://localhost:3000",
        }
    )
    app = create_app(settings, session_factory=sf)
    client = TestClient(app)
    assert (
        client.post(
            "/v1/auth/login",
            json={"username": "job_admin", "password": "Job!Admin#Password123"},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )

    bg_res = client.post(
        "/v1/admin/run-detect-now",
        json={
            "use_sample": True,
            "background": True,
            "idempotency_key": "admin-bg-001",
            "timeout_seconds": 60.0,
        },
        headers=CSRF_HEADERS,
    )
    assert bg_res.status_code == 200
    job_id = bg_res.json()["job_id"]

    # TestClient completes BackgroundTasks synchronously after the response; poll job endpoint.
    detail = client.get(f"/v1/admin/jobs/{job_id}")
    assert detail.status_code == 200
    body = detail.json()
    assert body["status"] == "completed"
    assert body["checkpoint"]["candidates_written"] > 0
    assert body["checkpoint"]["chart_points_written"] > 0
    assert secret not in str(body)

    jobs_list = client.get("/v1/admin/jobs?limit=10&offset=0")
    assert jobs_list.status_code == 200
    assert any(item["job_id"] == job_id for item in jobs_list.json()["items"])


def test_three_day_scripted_simulation_and_verdict_conflict_rule(tmp_path: Path) -> None:
    """Three-day simulation: verdicts change tomorrow's list & senior role conflict wins."""
    db_url, raw_dir, pq_dir, rep_dir, samples_dir = _setup_synthetic_workspace(
        tmp_path, db_name="sim3.db"
    )
    sf = create_session_factory(db_url)
    store_repo = SQLAlchemyStoreRepository(sf)
    audit_repo = SQLAlchemyAuditRepository(sf)
    closure = ClosureService(sf)

    mgr_scope = Scope(
        user_id="usr_mgr_1", role=Role.STORE_MANAGER, allowed_store_ids=frozenset({"S001"})
    )
    analyst_scope = Scope(
        user_id="usr_an_1", role=Role.REGIONAL_ANALYST, allowed_store_ids=frozenset({"S001"})
    )
    admin_scope = Scope(
        user_id="usr_adm_1", role=Role.ADMIN, allowed_store_ids=frozenset({"S001", "S002"})
    )

    # Seed users referenced by FKs in `verdicts`
    auth_repo = SQLAlchemyAuthRepository(sf)
    now = datetime(2026, 9, 10, 9, 0, tzinfo=UTC)
    for uid, uname, role in [
        ("usr_mgr_1", "sim_mgr", Role.STORE_MANAGER),
        ("usr_an_1", "sim_analyst", Role.REGIONAL_ANALYST),
        ("usr_adm_1", "sim_super", Role.ADMIN),
    ]:
        auth_repo.create_user(
            User(
                user_id=uid,
                username=uname,
                password_hash=hash_password("Pass!Word#1234"),
                role=role,
                is_active=True,
                source=SourceKind.SYNTHETIC,
                created_at=now,
            ),
            store_ids=("S001",) if role != Role.ADMIN else ("S001", "S002"),
        )

    skus = [f"SKU{i:03d}" for i in range(1, 26)]
    phantom_map = {
        "SKU001": date(2026, 9, 1),
        "SKU002": date(2026, 9, 3),
        "SKU003": date(2026, 9, 5),
        "SKU004": date(2026, 9, 7),
    }

    # --- DAY 1 (2026-09-10): ingest history up to D1 and detect ---
    d1 = date(2026, 9, 10)
    d1_dates = [date(2026, 8, 12) + timedelta(days=i) for i in range(30)]
    assert d1_dates[-1] == d1
    csv_d1 = tmp_path / "sim_d1.csv"
    _write_synthetic_csv(
        csv_d1, dates=d1_dates, stores=["S001", "S002"], skus=skus, phantom_skus=phantom_map
    )
    run_ingest_cli(
        file_path=csv_d1,
        database_url=db_url,
        raw_store_dir=raw_dir,
        parquet_dir=pq_dir,
        reports_dir=rep_dir,
        source_kind=SourceKind.SYNTHETIC,
    )
    run_detect_cli(
        database_url=db_url,
        parquet_dir=pq_dir,
        samples_dir=samples_dir,
        target_date=d1,
    )
    day1_s1 = store_repo.list_candidates(mgr_scope, store_id="S001", candidate_date=d1)
    assert len(day1_s1) > 0
    day1_skus = [c.sku_id for c in day1_s1]
    assert "SKU001" in day1_skus
    assert "SKU002" in day1_skus

    # Conflict Rule Test 1 (Senior AFTER Junior):
    # Manager marks SKU001 as `shelf_fine`, then Admin overrides with `found_phantom`.
    v_mgr = closure.record_verdict(
        scope=mgr_scope,
        store_id="S001",
        sku_id="SKU001",
        verdict_date=d1,
        reason_code=VerdictReasonCode.SHELF_FINE,
        idempotency_key="sim-v1-mgr",
        previous_on_hand=8.0,
        source=SourceKind.SYNTHETIC,
    )
    assert v_mgr.superseded_by_conflict is False
    assert v_mgr.stock_adjustment is None

    v_adm = closure.record_verdict(
        scope=admin_scope,
        store_id="S001",
        sku_id="SKU001",
        verdict_date=d1,
        reason_code=VerdictReasonCode.FOUND_PHANTOM,
        idempotency_key="sim-v1-adm",
        previous_on_hand=8.0,
        new_on_hand=0.0,
        expected_daily_demand=4.0,
        lead_time_days=3,
        source=SourceKind.SYNTHETIC,
    )
    assert v_adm.superseded_by_conflict is False
    assert v_adm.stock_adjustment is not None
    assert v_adm.reorder_suggestion is not None
    assert v_adm.reorder_suggestion.suggested_qty == 12.0

    # Conflict Rule Test 2 (Junior AFTER Senior):
    # Analyst marks SKU002 `found_phantom` first; later Manager marks conflicting `shelf_fine`.
    v_an = closure.record_verdict(
        scope=analyst_scope,
        store_id="S001",
        sku_id="SKU002",
        verdict_date=d1,
        reason_code=VerdictReasonCode.FOUND_PHANTOM,
        idempotency_key="sim-v2-an",
        previous_on_hand=8.0,
        new_on_hand=0.0,
        expected_daily_demand=4.0,
        source=SourceKind.SYNTHETIC,
    )
    assert v_an.stock_adjustment is not None

    v_mgr_late = closure.record_verdict(
        scope=mgr_scope,
        store_id="S001",
        sku_id="SKU002",
        verdict_date=d1,
        reason_code=VerdictReasonCode.SHELF_FINE,
        idempotency_key="sim-v2-mgr-late",
        previous_on_hand=8.0,
        source=SourceKind.SYNTHETIC,
    )
    assert v_mgr_late.superseded_by_conflict is True
    assert v_mgr_late.effective_verdict_id == v_an.verdict.verdict_id

    # Both verdict histories MUST remain intact in append-only verdicts table!
    hist_sku1 = store_repo.list_verdicts(admin_scope, store_id="S001", sku_id="SKU001")
    hist_sku2 = store_repo.list_verdicts(admin_scope, store_id="S001", sku_id="SKU002")
    assert len(hist_sku1) == 2
    assert len(hist_sku2) == 2
    resolved = resolve_effective_verdicts(
        store_repo.list_active_verdicts(admin_scope, store_id="S001")
    )
    assert resolved[("SKU001", d1)].verdict_id == v_adm.verdict.verdict_id
    assert resolved[("SKU002", d1)].verdict_id == v_an.verdict.verdict_id
    # Senior analyst's StockAdjustment on SKU002 must stay active (not reverted by junior).
    adjs = [
        a
        for a in store_repo.list_stock_adjustments(admin_scope, store_id="S001")
        if a.sku_id == "SKU002"
    ]
    assert len(adjs) == 1 and adjs[0].is_reverted is False

    # --- DAY 2 (2026-09-11): new day arrives; SKU001 & SKU002 MUST drop from Day 2 list! ---
    d2 = date(2026, 9, 11)
    csv_d2 = tmp_path / "sim_d2.csv"
    _write_synthetic_csv(
        csv_d2, dates=[d2], stores=["S001", "S002"], skus=skus, phantom_skus=phantom_map, seed=43
    )
    run_ingest_cli(
        file_path=csv_d2,
        database_url=db_url,
        raw_store_dir=raw_dir,
        parquet_dir=pq_dir,
        reports_dir=rep_dir,
        source_kind=SourceKind.SYNTHETIC,
    )
    run_detect_cli(
        database_url=db_url,
        parquet_dir=pq_dir,
        samples_dir=samples_dir,
        target_date=d2,
    )
    day2_s1 = store_repo.list_candidates(mgr_scope, store_id="S001", candidate_date=d2)
    day2_skus = [c.sku_id for c in day2_s1]
    assert "SKU001" not in day2_skus
    assert "SKU002" not in day2_skus
    assert "SKU003" in day2_skus
    assert day2_skus != day1_skus

    # Verify SKU003 on Day 2 evening -> shelf_fine
    closure.record_verdict(
        scope=mgr_scope,
        store_id="S001",
        sku_id="SKU003",
        verdict_date=d2,
        reason_code=VerdictReasonCode.SHELF_FINE,
        idempotency_key="sim-v3-mgr",
        previous_on_hand=8.0,
        source=SourceKind.SYNTHETIC,
    )

    # --- DAY 3 (2026-09-12): Day 3 list drops SKU003 too, and chart_series advances to D3 ---
    d3 = date(2026, 9, 12)
    csv_d3 = tmp_path / "sim_d3.csv"
    _write_synthetic_csv(
        csv_d3, dates=[d3], stores=["S001", "S002"], skus=skus, phantom_skus=phantom_map, seed=44
    )
    run_ingest_cli(
        file_path=csv_d3,
        database_url=db_url,
        raw_store_dir=raw_dir,
        parquet_dir=pq_dir,
        reports_dir=rep_dir,
        source_kind=SourceKind.SYNTHETIC,
    )
    run_detect_cli(
        database_url=db_url,
        parquet_dir=pq_dir,
        samples_dir=samples_dir,
        target_date=d3,
    )
    day3_s1 = store_repo.list_candidates(mgr_scope, store_id="S001", candidate_date=d3)
    day3_skus = [c.sku_id for c in day3_s1]
    assert "SKU003" not in day3_skus
    assert day3_skus != day2_skus

    # Chart series for remaining phantom SKU004 must include D1, D2, and D3 points
    series_sku4 = store_repo.list_chart_series(mgr_scope, store_id="S001", sku_id="SKU004")
    dates_in_series = {pt.series_date for pt in series_sku4}
    assert {d1, d2, d3}.issubset(dates_in_series)

    audit_check = verify_audit_chain(audit_repo)
    assert audit_check.is_valid is True
