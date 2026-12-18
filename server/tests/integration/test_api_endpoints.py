"""Integration tests for Prompt 12 API endpoints, atomic closure, exports, and admin."""

from __future__ import annotations

import csv
import json
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from alembic import command
from alembic.config import Config
from app.domain.models import (
    Candidate,
    CandidateScopeFlag,
    CandidateType,
    DetectabilityRecord,
    FilterState,
    Sku,
    SourceKind,
    Store,
    StoreHealthWeekly,
    SystemicIssue,
)
from app.domain.scope import Role, Scope
from app.main import create_app
from app.repositories.read_api import FileReadConfig
from app.repositories.sqlite import (
    SQLAlchemyAuditRepository,
    SQLAlchemyStoreRepository,
    SQLAlchemySystemMetadataRepository,
    create_session_factory,
)
from app.services.access_service import AccessService
from app.settings import Settings
from cli.create_admin import create_admin_interactive
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

CSRF_HEADERS = {
    "Origin": "http://localhost:3000",
    "X-Requested-With": "XMLHttpRequest",
}


def _build_api_fixture(
    tmp_path: Path,
) -> tuple[FastAPI, sessionmaker[Session], TestClient, TestClient, TestClient, TestClient]:
    db_path = tmp_path / "api_integration.db"
    db_url = f"sqlite:///{db_path.as_posix()}"
    server_dir = Path(__file__).resolve().parents[2]
    repo_root = server_dir.parent

    cfg = Config(str(server_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(server_dir / "migrations"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(cfg, "head")
    sf = create_session_factory(db_url)

    now = datetime(2026, 9, 10, 9, 0, tzinfo=UTC)
    meta = SQLAlchemySystemMetadataRepository(sf)
    meta.upsert_stores_and_skus(
        [
            Store(
                store_id="S001",
                name="Alpha Market",
                store_format="Market",
                region="North",
                timezone="Asia/Kolkata",
                source=SourceKind.SYNTHETIC,
                created_at=now,
            ),
            Store(
                store_id="S002",
                name="Beta Hyper",
                store_format="Hyper",
                region="South",
                timezone="Asia/Kolkata",
                source=SourceKind.SYNTHETIC,
                created_at=now,
            ),
        ],
        [
            Sku(
                sku_id="SKU001",
                name="=MaliciousFormulaName",
                category="Staples",
                unit_price=120.0,
                unit_margin=10.0,
                source=SourceKind.SYNTHETIC,
                created_at=now,
            ),
            Sku(
                sku_id="SKU002",
                name="High Margin Tea",
                category="Beverages",
                unit_price=300.0,
                unit_margin=120.0,
                source=SourceKind.SYNTHETIC,
                created_at=now,
            ),
            Sku(
                sku_id="SKU003",
                name="Plain Salt",
                category="Staples",
                unit_price=30.0,
                unit_margin=5.0,
                source=SourceKind.SYNTHETIC,
                created_at=now,
            ),
        ],
    )

    meta.replace_candidates_for_source(
        str(SourceKind.SYNTHETIC),
        [
            Candidate(
                candidate_id="cand_s1_001",
                candidate_date=date(2026, 9, 10),
                store_id="S001",
                sku_id="SKU001",
                score=0.90,
                candidate_type=CandidateType.PHANTOM,
                reason='=HYPERLINK("http://bad") Silent 6d; stock=5',
                evidence={
                    "days_silent_recorded": 6,
                    "expected_lost_units": 12.0,
                    "is_hypothesis": False,
                },
                onset_earliest=date(2026, 9, 3),
                onset_most_likely=date(2026, 9, 4),
                cause_hypotheses=[{"cause": "record_frozen", "score": 0.85}],
                scope_flag=CandidateScopeFlag.STORE_LOCAL,
                source=SourceKind.SYNTHETIC,
                created_at=now,
            ),
            Candidate(
                candidate_id="cand_s1_002",
                candidate_date=date(2026, 9, 10),
                store_id="S001",
                sku_id="SKU002",
                score=0.50,
                candidate_type=CandidateType.MISPLACED,
                reason="Silent 4d; stock=8; misplaced hypothesis",
                evidence={
                    "days_silent_recorded": 4,
                    "expected_lost_units": 6.0,
                    "is_hypothesis": True,
                },
                onset_earliest=date(2026, 9, 5),
                onset_most_likely=date(2026, 9, 6),
                cause_hypotheses=[{"cause": "misplaced_shelf", "score": 0.72}],
                scope_flag=CandidateScopeFlag.STORE_LOCAL,
                source=SourceKind.SYNTHETIC,
                created_at=now,
            ),
            Candidate(
                candidate_id="cand_s2_001",
                candidate_date=date(2026, 9, 10),
                store_id="S002",
                sku_id="SKU003",
                score=0.80,
                candidate_type=CandidateType.PHANTOM,
                reason="Silent 5d; stock=4",
                evidence={"days_silent_recorded": 5, "expected_lost_units": 8.0},
                onset_earliest=date(2026, 9, 4),
                onset_most_likely=date(2026, 9, 5),
                cause_hypotheses=[],
                scope_flag=CandidateScopeFlag.STORE_LOCAL,
                source=SourceKind.SYNTHETIC,
                created_at=now,
            ),
        ],
    )
    meta.replace_systemic_issues_for_source(
        str(SourceKind.SYNTHETIC),
        [
            SystemicIssue(
                issue_id="sys_2026-09-10_SKU001",
                issue_date=date(2026, 9, 10),
                sku_id="SKU001",
                affected_store_ids=("S001", "S002"),
                affected_store_count=2,
                onset_date=date(2026, 9, 5),
                estimated_lost_units=18.5,
                summary="Chain-wide silence on SKU001 across 2 stores",
                source=SourceKind.SYNTHETIC,
                created_at=now,
            )
        ],
    )
    meta.replace_detectability_for_source(
        str(SourceKind.SYNTHETIC),
        [
            DetectabilityRecord(
                record_id="det_s1_sku3",
                store_id="S001",
                sku_id="SKU003",
                expected_daily_demand=0.25,
                days_to_detect=21,
                is_blind_spot=True,
                cycle_count_cadence_days=7,
                source=SourceKind.SYNTHETIC,
                updated_at=now,
            ),
            DetectabilityRecord(
                record_id="det_s2_sku3",
                store_id="S002",
                sku_id="SKU003",
                expected_daily_demand=1.8,
                days_to_detect=4,
                is_blind_spot=False,
                cycle_count_cadence_days=30,
                source=SourceKind.SYNTHETIC,
                updated_at=now,
            ),
        ],
    )
    meta.replace_filter_states_for_source(
        str(SourceKind.SYNTHETIC),
        [
            FilterState(
                store_id="S001",
                sku_id="SKU001",
                last_date=date(2026, 9, 9),
                posterior_phantom=0.91,
                expected_demand=2.0,
                silent_days=6,
                state_payload={"log_odds": 2.3, "expected_demand": 2.0},
                source=SourceKind.SYNTHETIC,
                updated_at=now,
            )
        ],
    )

    store_repo = SQLAlchemyStoreRepository(sf)
    s1_scope = Scope(user_id="seed", role=Role.ADMIN, allowed_store_ids=frozenset({"S001"}))
    store_repo.save_store_health_weekly(
        s1_scope,
        StoreHealthWeekly(
            health_id="hlth_S001_2026-09-07",
            week_start=date(2026, 9, 7),
            store_id="S001",
            phantom_rate_estimate=0.12,
            phantom_rate_ci_low=0.05,
            phantom_rate_ci_high=0.22,
            trend_delta=-0.03,
            cause_mix={"record_frozen": 1.0},
            blind_spot_count=1,
            source=SourceKind.SYNTHETIC,
            created_at=now,
        ),
    )

    # Seed users: admin, store_manager (S001), hq_planner (S001, S002)
    prompts = iter(["api_admin"])
    admin_pw = "Api!Admin#Secret99"
    secrets = iter([admin_pw, admin_pw])
    admin = create_admin_interactive(
        sf,
        prompt_fn=lambda _p: next(prompts),
        secret_fn=lambda _p: next(secrets),
        source=SourceKind.SYNTHETIC,
    )
    svc = AccessService(sf)
    inv_mgr = svc.create_invite(
        actor_user_id=admin.user_id,
        role=Role.STORE_MANAGER,
        store_ids=("S001",),
        source=SourceKind.SYNTHETIC,
    )
    mgr_pw = "Api!Manager#Secret99"
    svc.signup_with_invite(
        username="api_mgr_s1",
        password=mgr_pw,
        invite_code=inv_mgr.raw_code,
        source=SourceKind.SYNTHETIC,
    )
    inv_hq = svc.create_invite(
        actor_user_id=admin.user_id,
        role=Role.HQ_PLANNER,
        store_ids=("S001", "S002"),
        source=SourceKind.SYNTHETIC,
    )
    hq_pw = "Api!HqPlanner#Secret99"
    svc.signup_with_invite(
        username="api_hq",
        password=hq_pw,
        invite_code=inv_hq.raw_code,
        source=SourceKind.SYNTHETIC,
    )

    reports_dir = tmp_path / "reports"
    reports_dir.mkdir(parents=True, exist_ok=True)
    # Copy tracked JSON reports cleanly if available in repo, else write minimal JSON fixture
    src_impact = repo_root / "reports" / "impact.json"
    if src_impact.is_file():
        (reports_dir / "impact.json").write_text(
            src_impact.read_text(encoding="utf-8"), encoding="utf-8"
        )
    else:
        (reports_dir / "impact.json").write_text(
            json.dumps(
                {
                    "dataset_name": "synthetic fixture",
                    "dataset_sha256": "abc",
                    "formula": {},
                    "tagged_inputs": [],
                    "dev_stores_summary": {},
                    "chain_scaled_summary": {},
                    "dev_monte_carlo": {},
                    "chain_monte_carlo": {},
                    "sensitivity_table": [],
                    "benchmark_comparison": [],
                    "methodology_notes": [],
                }
            ),
            encoding="utf-8",
        )

    settings = Settings.model_validate(
        {
            "APP_ENV": "test",
            "DATABASE_URL": db_url,
            "SESSION_SECRET": "super-secret-session-test-key-0123456789",
            "ALLOWED_ORIGINS": "http://localhost:3000",
            "COOKIE_SECURE": False,
        }
    )
    app = create_app(settings, session_factory=sf)
    app.state.reports_dir = reports_dir
    app.state.parquet_dir = tmp_path / "parquet"
    app.state.raw_store_dir = tmp_path / "raw_store"
    app.state.samples_dir = repo_root / "data" / "samples"
    app.state.read_api_config = FileReadConfig(
        raw_data_dir=repo_root / "data" / "samples",
        predictions_dev_path=repo_root / "reports" / "submission_sample.csv",
        predictions_test_path=repo_root / "reports" / "submission_sample.csv",
        evidence_score_path=reports_dir / "impact.json",
    )

    anon = TestClient(app)
    admin_client = TestClient(app)
    mgr_client = TestClient(app)
    hq_client = TestClient(app)
    assert (
        admin_client.post(
            "/v1/auth/login",
            json={"username": "api_admin", "password": admin_pw},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    assert (
        mgr_client.post(
            "/v1/auth/login",
            json={"username": "api_mgr_s1", "password": mgr_pw},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    assert (
        hq_client.post(
            "/v1/auth/login",
            json={"username": "api_hq", "password": hq_pw},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    return app, sf, anon, admin_client, mgr_client, hq_client


def test_health_probes_daily_list_candidate_and_csv_export(tmp_path: Path) -> None:
    """Probes return no data; daily-list respects objective/cap; CSV neutralizes formulas."""
    app, sf, anon, _admin, mgr, _hq = _build_api_fixture(tmp_path)

    hz = anon.get("/healthz")
    assert hz.status_code == 204
    assert hz.content == b""

    rz = anon.get("/readyz")
    assert rz.status_code == 204
    assert rz.content == b""

    app.state.session_factory = None
    rz_down = anon.get("/readyz")
    assert rz_down.status_code == 503
    assert rz_down.content == b""
    app.state.session_factory = sf

    # Daily list benchmark vs business ordering + candidate detail
    bench = mgr.get("/v1/stores/S001/daily-list?date=2026-09-10&objective=benchmark")
    assert bench.status_code == 200
    assert [i["sku_id"] for i in bench.json()["items"]] == ["SKU001", "SKU002"]

    biz = mgr.get("/v1/stores/S001/daily-list?date=2026-09-10&objective=business")
    assert biz.status_code == 200
    # SKU002 (0.5 * 120 = 60) beats SKU001 (0.9 * 10 = 9) under margin objective
    assert [i["sku_id"] for i in biz.json()["items"]] == ["SKU002", "SKU001"]

    detail = mgr.get("/v1/stores/S001/candidates/cand_s1_001")
    assert detail.status_code == 200
    assert detail.json()["sku_id"] == "SKU001"
    assert detail.json()["onset_most_likely"] == "2026-09-04"

    # Cross-store candidate read -> 403
    assert mgr.get("/v1/stores/S002/candidates/cand_s2_001").status_code == 403

    # Formula-neutralized CSV export
    csv_res = mgr.get("/v1/stores/S001/daily-list/export.csv?date=2026-09-10")
    assert csv_res.status_code == 200
    assert csv_res.headers["content-type"].startswith("text/csv")
    rows = list(csv.DictReader(csv_res.text.splitlines()))
    assert len(rows) == 2
    assert rows[0]["reason"].startswith("'=")


def test_verdict_atomic_phantom_closure_idempotency_and_undo(tmp_path: Path) -> None:
    """Confirming phantom writes adjustment & queued reset atomically; non-phantom does not."""
    _app, sf, _anon, _admin, mgr, _hq = _build_api_fixture(tmp_path)
    store_repo = SQLAlchemyStoreRepository(sf)
    audit_repo = SQLAlchemyAuditRepository(sf)
    s1_scope = Scope(user_id="test", role=Role.STORE_MANAGER, allowed_store_ids=frozenset({"S001"}))

    # 1. Non-phantom verdict (`shelf_fine`) writes verdict only, zero adjustment or state reset
    res_fine = mgr.post(
        "/v1/stores/S001/verdicts",
        json={
            "sku_id": "SKU002",
            "verdict_date": "2026-09-10",
            "reason_code": "shelf_fine",
            "idempotency_key": "key-fine-001",
            "previous_on_hand": 8.0,
        },
        headers=CSRF_HEADERS,
    )
    assert res_fine.status_code == 201
    fine_body = res_fine.json()
    assert fine_body["stock_adjustment"] is None
    assert fine_body["reorder_suggestion"] is None
    assert fine_body["state_reset_queued"] is False
    assert store_repo.list_stock_adjustments(s1_scope, store_id="S001") == []

    # 2. Confirmed phantom verdict writes verdict + adjustment + queued reset + reorder + audit
    res_ph = mgr.post(
        "/v1/stores/S001/verdicts",
        json={
            "sku_id": "SKU001",
            "verdict_date": "2026-09-10",
            "reason_code": "found_phantom",
            "idempotency_key": "test-verdict-001",
            "previous_on_hand": 7.0,
            "new_on_hand": 0.0,
            "expected_daily_demand": 2.5,
            "lead_time_days": 4,
            "notes": "Verified empty shelf",
        },
        headers=CSRF_HEADERS,
    )
    assert res_ph.status_code == 201
    ph_body = res_ph.json()
    assert ph_body["idempotent_replay"] is False
    assert ph_body["state_reset_queued"] is True
    assert ph_body["stock_adjustment"]["previous_on_hand"] == 7.0
    assert ph_body["stock_adjustment"]["new_on_hand"] == 0.0
    assert ph_body["reorder_suggestion"]["suggested_qty"] == 10.0

    # Verify FilterState queued reset persisted
    states = [
        fs
        for fs in store_repo.list_filter_states(s1_scope, store_id="S001")
        if fs.sku_id == "SKU001"
    ]
    assert len(states) == 1
    assert states[0].silent_days == 0
    assert states[0].state_payload.get("reset_queued") is True

    # 3. Idempotent replay with same key & payload returns same verdict_id cleanly
    replay = mgr.post(
        "/v1/stores/S001/verdicts",
        json={
            "sku_id": "SKU001",
            "verdict_date": "2026-09-10",
            "reason_code": "found_phantom",
            "idempotency_key": "test-verdict-001",
            "previous_on_hand": 7.0,
            "new_on_hand": 0.0,
        },
        headers=CSRF_HEADERS,
    )
    assert replay.status_code == 201
    assert replay.json()["idempotent_replay"] is True
    assert replay.json()["verdict_id"] == ph_body["verdict_id"]
    assert len(store_repo.list_stock_adjustments(s1_scope, store_id="S001")) == 1

    # 4. Same key with mismatched payload -> 409 Conflict under uniform error schema
    conflict = mgr.post(
        "/v1/stores/S001/verdicts",
        json={
            "sku_id": "SKU003",
            "verdict_date": "2026-09-10",
            "reason_code": "found_phantom",
            "idempotency_key": "test-verdict-001",
            "previous_on_hand": 7.0,
        },
        headers=CSRF_HEADERS,
    )
    assert conflict.status_code == 409
    assert set(conflict.json().keys()) == {"detail"}

    # 5. Undo reverses stock adjustment and restores FilterState while keeping verdict
    undo_res = mgr.post(
        f"/v1/stores/S001/verdicts/{ph_body['verdict_id']}/undo",
        headers=CSRF_HEADERS,
    )
    assert undo_res.status_code == 200
    assert undo_res.json()["reverted_adjustment"]["is_reverted"] is True
    assert undo_res.json()["filter_state_restored"] is True
    assert len(audit_repo.list_entries(limit=100)) >= 4


def test_impact_model_lab_insights_and_admin_endpoints(tmp_path: Path) -> None:
    """Impact, model-lab, insights, and admin routes return allow-listed payloads safely."""
    _app, _sf, _anon, admin, mgr, hq = _build_api_fixture(tmp_path)

    # Impact get + recalc
    imp_get = mgr.get("/v1/impact")
    assert imp_get.status_code == 200
    imp_calc = mgr.post(
        "/v1/impact/recalculate",
        json={"scope_mode": "chain", "recovery_rate": 0.9},
        headers=CSRF_HEADERS,
    )
    assert imp_calc.status_code == 200
    assert imp_calc.json()["assumptions"]["recovery_rate"] == 0.9

    # Model-lab summary
    ml = mgr.get("/v1/model-lab/summary")
    assert ml.status_code == 200
    assert set(ml.json().keys()) == {
        "dev_score",
        "learned_validation",
        "latest_backtest",
        "asof_check",
    }

    # Insights: HQ sees systemic queue; manager gets 403
    assert mgr.get("/v1/insights/systemic-queue").status_code == 403
    hq_sys = hq.get("/v1/insights/systemic-queue")
    assert hq_sys.status_code == 200
    assert hq_sys.json()["items"][0]["sku_id"] == "SKU001"

    # Blind-spots & health & fix cards
    bs = mgr.get("/v1/insights/blind-spots?blind_spots_only=true")
    assert bs.status_code == 200
    assert [i["store_id"] for i in bs.json()["items"]] == ["S001"]
    assert mgr.get("/v1/insights/blind-spots?store_id=S002").status_code == 403

    hl = mgr.get("/v1/insights/stores/S001/health")
    assert hl.status_code == 200
    assert len(hl.json()["digest_lines"]) == 1
    assert "[ESTIMATE]" in hl.json()["digest_lines"][0]

    fc = mgr.get("/v1/insights/stores/S001/fix-cards")
    assert fc.status_code == 200
    assert fc.json()["recovery"]["is_gated"] is True
    assert fc.json()["recovery"]["mean_recovery_ratio"] is None

    # Admin reads & mutations: verify NO password_hash / code_hash leaked
    users_res = admin.get("/v1/admin/users")
    assert users_res.status_code == 200
    for u in users_res.json()["items"]:
        assert "password_hash" not in u
        assert "password" not in u

    inv_res = admin.get("/v1/admin/invites")
    assert inv_res.status_code == 200
    for inv in inv_res.json()["items"]:
        assert "code_hash" not in inv
        assert "invite_code" not in inv

    # Admin config version creation
    cfg_res = admin.post(
        "/v1/admin/config-versions",
        json={"payload": {"max_per_store_day": 20, "ranker": "learned"}},
        headers=CSRF_HEADERS,
    )
    assert cfg_res.status_code == 201
    assert cfg_res.json()["version"] == 1
    assert admin.get("/v1/admin/config-versions").json()["items"][0]["version"] == 1

    # Admin safe CSV upload -> creates ingest run + health check + audit chain valid
    up_res = admin.post(
        "/v1/admin/uploads",
        json={
            "filename": "daily_batch.csv",
            "content_text": (
                "date,store_id,sku_id,units_sold,on_hand,on_promo\n"
                f"{date(2026, 9, 9).isoformat()},S001,SKU001,3,5,0\n"
                f"{(date(2026, 9, 10) - timedelta(days=1)).isoformat()},S001,SKU002,2,8,1\n"
            ),
        },
        headers=CSRF_HEADERS,
    )
    assert up_res.status_code == 201
    run_id = up_res.json()["run_id"]
    assert len(admin.get("/v1/admin/ingest-runs").json()["items"]) == 1
    assert admin.get(f"/v1/admin/ingest-runs/{run_id}/quarantine").status_code == 200

    # Admin run-detect-now & audit & data-health
    det_res = admin.post(
        "/v1/admin/run-detect-now",
        json={"use_sample": True},
        headers=CSRF_HEADERS,
    )
    assert det_res.status_code == 200
    assert det_res.json()["candidates_written"] > 0

    audit_res = admin.get("/v1/admin/audit")
    assert audit_res.status_code == 200
    assert audit_res.json()["chain_valid"] is True

    dh_res = admin.get("/v1/admin/data-health")
    assert dh_res.status_code == 200
    assert dh_res.json()["audit_chain_valid"] is True
    assert dh_res.json()["table_counts"]["stores"] >= 2
