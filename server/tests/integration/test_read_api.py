"""Integration tests for Prompt F0 read-only API endpoints & snapshot exporter (CI sample)."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

from alembic import command
from alembic.config import Config
from app.domain.models import SourceKind
from app.domain.scope import Role
from app.main import create_app
from app.repositories.read_api import FileReadConfig
from app.repositories.sqlite import create_session_factory
from app.services.access_service import AccessService
from app.settings import Settings
from cli.create_admin import create_admin_interactive
from cli.export_snapshot import export_snapshot
from cli.submit import run_submit
from fastapi.testclient import TestClient

CSRF_HEADERS = {
    "Origin": "http://localhost:3000",
    "X-Requested-With": "XMLHttpRequest",
}


def _setup_sample_env(
    tmp_path: Path,
) -> tuple[TestClient, TestClient, TestClient, TestClient, Path, Path]:
    repo_root = Path(__file__).resolve().parents[3]
    samples_dir = repo_root / "data" / "samples"
    pred_csv = tmp_path / "sample_dev_preds.csv"
    run_submit(
        samples_dir=samples_dir,
        test_output_path=pred_csv,
        use_sample=True,
        run_official_eval=False,
    )
    ev_json = tmp_path / "r1_dev_score.json"
    ev_json.write_text(
        json.dumps({"primary_score": 0.42, "n_stores": 3}),
        encoding="utf-8",
    )

    db_path = tmp_path / "read_api.db"
    db_url = f"sqlite:///{db_path.as_posix()}"
    server_dir = Path(__file__).resolve().parents[2]
    cfg = Config(str(server_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(server_dir / "migrations"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(cfg, "head")
    sf = create_session_factory(db_url)

    prompts = iter(["read_admin"])
    admin_pw = "ReadApi!Admin#2026"
    secrets = iter([admin_pw, admin_pw])
    admin = create_admin_interactive(
        sf,
        prompt_fn=lambda _p: next(prompts),
        secret_fn=lambda _p: next(secrets),
        source=SourceKind.SYNTHETIC,
    )
    svc = AccessService(sf)
    mgr_inv = svc.create_invite(
        actor_user_id=admin.user_id,
        role=Role.STORE_MANAGER,
        store_ids=("S001",),
        source=SourceKind.SYNTHETIC,
    )
    analyst_inv = svc.create_invite(
        actor_user_id=admin.user_id,
        role=Role.REGIONAL_ANALYST,
        store_ids=(),
        source=SourceKind.SYNTHETIC,
    )
    mgr_pw = "ReadApi!Manager#2026"
    analyst_pw = "ReadApi!Analyst#2026"
    svc.signup_with_invite(username="mgr_one", password=mgr_pw, invite_code=mgr_inv.raw_code)
    svc.signup_with_invite(
        username="analyst_all", password=analyst_pw, invite_code=analyst_inv.raw_code
    )

    settings = Settings.model_validate(
        {
            "APP_ENV": "test",
            "DATABASE_URL": db_url,
            "SESSION_SECRET": "xK9$mP2qR7vL4nZ8wT5cB1yF6hJ3dN0s",
            "ALLOWED_ORIGINS": "http://localhost:3000",
            "COOKIE_SECURE": False,
            "RAW_DATA_DIR": str(samples_dir),
            "PREDICTIONS_DEV_PATH": str(pred_csv),
            "PREDICTIONS_TEST_PATH": str(pred_csv),
            "EVIDENCE_SCORE_PATH": str(ev_json),
        }
    )
    app = create_app(settings, session_factory=sf)
    app.state.read_api_config = FileReadConfig(
        raw_data_dir=samples_dir,
        predictions_dev_path=pred_csv,
        predictions_test_path=pred_csv,
        evidence_score_path=ev_json,
    )

    anon = TestClient(app)
    admin_client = TestClient(app)
    mgr_client = TestClient(app)
    analyst_client = TestClient(app)

    assert (
        admin_client.post(
            "/v1/auth/login",
            json={"username": "read_admin", "password": admin_pw},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    assert (
        mgr_client.post(
            "/v1/auth/login",
            json={"username": "mgr_one", "password": mgr_pw},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    assert (
        analyst_client.post(
            "/v1/auth/login",
            json={"username": "analyst_all", "password": analyst_pw},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    _ = datetime.now(UTC)
    return anon, admin_client, mgr_client, analyst_client, samples_dir, pred_csv


def test_read_api_auth_scoping_validation_and_payloads(tmp_path: Path) -> None:
    """Verify 401/403 scoping, parameter validation, and real rows on synthetic sample."""
    anon, _admin, mgr, analyst, samples_dir, pred_csv = _setup_sample_env(tmp_path)

    # 401 when unauthenticated
    assert anon.get("/v1/stores").status_code == 401
    assert anon.get("/v1/dates?store_id=S001").status_code == 401
    assert anon.get("/v1/lists?store_id=S001&date=2026-08-01").status_code == 401
    assert (
        anon.get("/v1/series?store_id=S001&sku_id=SKU0001&end_date=2026-08-01").status_code == 401
    )
    assert anon.get("/v1/evidence").status_code == 401

    # Store manager sees only S001; analyst sees all 3 stores
    mgr_stores = mgr.get("/v1/stores").json()["stores"]
    assert [s["store_id"] for s in mgr_stores] == ["S001"]
    analyst_stores = analyst.get("/v1/stores").json()["stores"]
    assert [s["store_id"] for s in analyst_stores] == ["S001", "S002", "S003"]

    # Cross-store reads return 403 for S001 manager requesting S002
    assert mgr.get("/v1/dates?store_id=S002").status_code == 403
    assert mgr.get("/v1/lists?store_id=S002&date=2026-08-01").status_code == 403
    assert (
        mgr.get("/v1/series?store_id=S002&sku_id=SKU0001&end_date=2026-08-01").status_code == 403
    )

    # Validation checks
    assert mgr.get("/v1/dates?store_id=BAD;STORE").status_code == 422
    assert (
        mgr.get("/v1/series?store_id=S001&sku_id=SKU0001&end_date=2026-08-01&days=500").status_code
        == 422
    )

    # Valid reads on S001: pick a date within truth_sample.csv window (`<= 2026-09-30`)
    dates_res = mgr.get("/v1/dates?store_id=S001")
    assert dates_res.status_code == 200
    available_dates = dates_res.json()["dates"]
    assert len(available_dates) > 1
    chosen_date = available_dates[1] if available_dates[0] > "2026-09-30" else available_dates[0]

    list_res = mgr.get(f"/v1/lists?store_id=S001&date={chosen_date}")
    assert list_res.status_code == 200
    list_body = list_res.json()
    assert 1 <= len(list_body["items"]) <= 20
    first_item = list_body["items"][0]
    assert first_item["sku_name"]
    assert first_item["reason"]
    assert first_item["known_label"] is not None

    series_res = mgr.get(
        f"/v1/series?store_id=S001&sku_id={first_item['sku_id']}&end_date={chosen_date}&days=60"
    )
    assert series_res.status_code == 200
    series_body = series_res.json()
    assert 1 <= len(series_body["rows"]) <= 60
    assert all(r["date"] <= chosen_date for r in series_body["rows"])

    ev_res = mgr.get("/v1/evidence")
    assert ev_res.status_code == 200
    assert ev_res.json()["report"]["primary_score"] == 0.42

    # Missing file returns plain 404
    cfg_missing = tmp_path / "empty_missing"
    cfg_missing.mkdir()
    mgr.app.state.read_api_config = FileReadConfig(  # type: ignore[union-attr]
        raw_data_dir=cfg_missing,
        predictions_dev_path=cfg_missing / "missing_dev.csv",
        predictions_test_path=cfg_missing / "missing_test.csv",
        evidence_score_path=cfg_missing / "missing_ev.json",
    )
    missing_res = mgr.get("/v1/dates?store_id=S001")
    assert missing_res.status_code == 404
    assert "make submit" in missing_res.json()["detail"].lower()

    # Exporter produces bounded valid JSON from synthetic sample
    snap_out = tmp_path / "snapshot.sample.json"
    summary = export_snapshot(
        raw_data_dir=samples_dir,
        predictions_dev_path=pred_csv,
        predictions_test_path=pred_csv,
        evidence_score_path=tmp_path / "missing_ev.json",
        out_path=snap_out,
        n_stores=2,
        n_days=5,
        series_days=30,
    )
    assert summary["stores"] == 2
    assert snap_out.is_file()
