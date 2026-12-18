"""Integration tests for `/v1/analytics/*` endpoints (hand-computed fixture & CI sample)."""

from __future__ import annotations

import csv
from pathlib import Path

from alembic import command
from alembic.config import Config
from app.domain.models import SourceKind
from app.domain.scope import Role
from app.main import create_app
from app.repositories.analytics_repository import clear_analytics_caches
from app.repositories.read_api import FileReadConfig
from app.repositories.sqlite import create_session_factory
from app.services.access_service import AccessService
from app.settings import Settings
from cli.create_admin import create_admin_interactive
from fastapi.testclient import TestClient

CSRF_HEADERS = {
    "Origin": "http://localhost:3000",
    "X-Requested-With": "XMLHttpRequest",
}


def _build_tiny_analytics_fixture(
    tmp_path: Path,
) -> tuple[TestClient, TestClient, TestClient, TestClient]:
    clear_analytics_caches()
    raw_dir = tmp_path / "tiny_raw"
    raw_dir.mkdir(parents=True, exist_ok=True)

    # 2 stores: ST1 (dev_labelled) and ST2 (test_hidden)
    with (raw_dir / "store_master.csv").open("w", encoding="utf-8", newline="") as h:
        w = csv.writer(h)
        w.writerow(["store_id", "store_name", "format", "region", "city", "state", "label_split"])
        w.writerow(["ST1", "Alpha Hyper", "Hyper", "South", "Kochi", "Kerala", "dev_labelled"])
        w.writerow(["ST2", "Beta Market", "Market", "North", "Lucknow", "UP", "test_hidden"])

    with (raw_dir / "sku_master.csv").open("w", encoding="utf-8", newline="") as h:
        w = csv.writer(h)
        w.writerow(["sku_id", "sku_name", "category"])
        w.writerow(["K1", "Dairy Milk", "Dairy"])
        w.writerow(["K2", "Basmati Rice", "Staples"])
        w.writerow(["K3", "Soap Bar", "Home Care"])

    # Observations across 2026-08-01 and 2026-08-02:
    # ST1 total sold = (10+15) + (12+13) = 50 units
    # ST2 total sold = (20+5) + (15+10) = 50 units
    with (raw_dir / "observations_sample.csv").open("w", encoding="utf-8", newline="") as h:
        w = csv.writer(h)
        w.writerow(["date", "store_id", "sku_id", "units_sold", "on_hand_eod", "on_promo"])
        w.writerow(["2026-08-01", "ST1", "K1", 10, 5, 0])
        w.writerow(["2026-08-01", "ST1", "K2", 15, 5, 0])
        w.writerow(["2026-08-02", "ST1", "K1", 12, 5, 0])
        w.writerow(["2026-08-02", "ST1", "K2", 13, 5, 0])
        w.writerow(["2026-08-01", "ST2", "K1", 20, 5, 0])
        w.writerow(["2026-08-01", "ST2", "K3", 5, 5, 0])
        w.writerow(["2026-08-02", "ST2", "K1", 15, 5, 0])
        w.writerow(["2026-08-02", "ST2", "K3", 10, 5, 0])

    # Dev truth covers 2026-08-01..2026-08-02; only (2026-08-01, ST1, K1) is a hit
    # (ST2 is test_hidden, so its dev_hit_rate MUST stay None even if in truth window).
    with (raw_dir / "dev_truth.csv").open("w", encoding="utf-8", newline="") as h:
        w = csv.writer(h)
        w.writerow(["date", "store_id", "sku_id", "label_type"])
        w.writerow(["2026-08-01", "ST1", "K1", "phantom"])
        w.writerow(["2026-08-01", "ST2", "K1", "phantom"])
        w.writerow(["2026-08-02", "ST2", "K3", "phantom"])

    # Predictions:
    # Day 1 ST1: [K1 (phantom, 0.8), K2 (misplaced, 0.4)]
    # Day 2 ST1: [K1 (phantom, 0.6), K3 (delisted, 0.2)] -> overlap with Day 1 = 1/2 = 0.5
    # ST1: flagged=4, phantom=2, misplaced=1, delisted=1, mean_conf=0.5, hit_rate=1/4=0.25
    # Day 1 ST2: [K1 (phantom, 0.9)]
    pred_csv = tmp_path / "preds.csv"
    with pred_csv.open("w", encoding="utf-8", newline="") as h:
        w = csv.writer(h)
        w.writerow(["date", "store_id", "sku_id", "rank", "confidence", "reason", "predicted_type"])
        w.writerow(["2026-08-01", "ST1", "K1", 1, 0.8, "silent 3d", "phantom"])
        w.writerow(["2026-08-01", "ST1", "K2", 2, 0.4, "silent 2d", "misplaced"])
        w.writerow(["2026-08-02", "ST1", "K1", 1, 0.6, "silent 4d", "phantom"])
        w.writerow(["2026-08-02", "ST1", "K3", 2, 0.2, "silent 30d", "delisted"])
        w.writerow(["2026-08-01", "ST2", "K1", 1, 0.9, "silent 5d", "phantom"])

    db_path = tmp_path / "analytics.db"
    db_url = f"sqlite:///{db_path.as_posix()}"
    server_dir = Path(__file__).resolve().parents[2]
    cfg = Config(str(server_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(server_dir / "migrations"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(cfg, "head")
    sf = create_session_factory(db_url)

    prompts = iter(["an_admin"])
    admin_pw = "Analytics!Admin#2026"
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
        store_ids=("ST1",),
        source=SourceKind.SYNTHETIC,
    )
    analyst_inv = svc.create_invite(
        actor_user_id=admin.user_id,
        role=Role.REGIONAL_ANALYST,
        store_ids=(),
        source=SourceKind.SYNTHETIC,
    )
    mgr_pw = "Analytics!Mgr#2026"
    analyst_pw = "Analytics!Analyst#2026"
    svc.signup_with_invite(username="an_mgr1", password=mgr_pw, invite_code=mgr_inv.raw_code)
    svc.signup_with_invite(
        username="an_analyst", password=analyst_pw, invite_code=analyst_inv.raw_code
    )

    settings = Settings.model_validate(
        {
            "APP_ENV": "test",
            "DATABASE_URL": db_url,
            "SESSION_SECRET": "xK9$mP2qR7vL4nZ8wT5cB1yF6hJ3dN0s",
            "ALLOWED_ORIGINS": "http://localhost:3000",
            "COOKIE_SECURE": False,
        }
    )
    app = create_app(settings, session_factory=sf)
    app.state.read_api_config = FileReadConfig(
        raw_data_dir=raw_dir,
        predictions_dev_path=pred_csv,
        predictions_test_path=pred_csv,
        evidence_score_path=tmp_path / "missing_ev.json",
    )

    anon = TestClient(app)
    admin_client = TestClient(app)
    mgr_client = TestClient(app)
    analyst_client = TestClient(app)

    assert (
        admin_client.post(
            "/v1/auth/login",
            json={"username": "an_admin", "password": admin_pw},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    assert (
        mgr_client.post(
            "/v1/auth/login",
            json={"username": "an_mgr1", "password": mgr_pw},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    assert (
        analyst_client.post(
            "/v1/auth/login",
            json={"username": "an_analyst", "password": analyst_pw},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    return anon, admin_client, mgr_client, analyst_client


def test_analytics_authz_validation_and_hand_computed_aggregates(tmp_path: Path) -> None:
    """Verify 401/403 isolation, parameter bounds, and exact hand-computed metrics."""
    anon, _admin, mgr, analyst = _build_tiny_analytics_fixture(tmp_path)

    # 401 unauthenticated on all three endpoints
    assert anon.get("/v1/analytics/overview").status_code == 401
    assert anon.get("/v1/analytics/store").status_code == 401
    assert anon.get("/v1/analytics/chain").status_code == 401

    # Validation checks (bad store_id, out-of-range dates, inverted window, >120d range)
    assert mgr.get("/v1/analytics/store").status_code == 422
    assert mgr.get("/v1/analytics/store?store_id=BAD;SQL").status_code == 422
    assert (
        analyst.get("/v1/analytics/overview?date_from=2026-08-02&date_to=2026-08-01").status_code
        == 422
    )
    assert (
        analyst.get("/v1/analytics/overview?date_from=2025-01-01&date_to=2026-08-01").status_code
        == 422
    )
    assert analyst.get("/v1/analytics/chain?date=2026-09-30").status_code == 422

    # Manager (scoped strictly to ST1) is blocked from ST2 drill-down (403)
    assert mgr.get("/v1/analytics/store?store_id=ST2").status_code == 403
    mgr_ov = mgr.get("/v1/analytics/overview?date_from=2026-08-01&date_to=2026-08-02").json()
    assert [s["store_id"] for s in mgr_ov["stores"]] == ["ST1"]

    # Chain endpoint respects manager store scope (does NOT reveal ST2 multi-store hit for K1)
    mgr_chain = mgr.get("/v1/analytics/chain?date=2026-08-01").json()
    assert mgr_chain["multi_store_skus"] == []

    # Analyst sees both ST1 & ST2 with exact hand-computed metrics
    ov = analyst.get("/v1/analytics/overview?date_from=2026-08-01&date_to=2026-08-02").json()
    assert ov["total_flags"] == 5
    assert ov["phantom_total"] == 3
    assert ov["misplaced_total"] == 1
    assert ov["delisted_total"] == 1
    assert ov["avg_list_stability"] == 0.5

    by_id = {row["store_id"]: row for row in ov["stores"]}
    st1 = by_id["ST1"]
    assert st1["flagged_total"] == 4
    assert st1["units_sold_total"] == 50.0
    assert st1["flags_per_1000_units"] == 80.0
    assert st1["mean_confidence"] == 0.5
    assert st1["dev_hit_rate"] == 0.25

    # test_hidden store never exposes dev_hit_rate
    st2 = by_id["ST2"]
    assert st2["flagged_total"] == 1
    assert st2["dev_hit_rate"] is None

    # Store drill-down
    st1_detail = analyst.get(
        "/v1/analytics/store?store_id=ST1&date_from=2026-08-01&date_to=2026-08-02"
    ).json()
    assert st1_detail["list_stability"] == 0.5
    assert [d["units_sold_total"] for d in st1_detail["daily"]] == [25.0, 25.0]
    assert st1_detail["persistent_skus"][0]["sku_id"] == "K1"
    assert st1_detail["persistent_skus"][0]["days_listed"] == 2
    assert st1_detail["top_categories"][0]["category"] == "Dairy"

    # Chain analytics sees K1 shared across ST1 & ST2 on 2026-08-01
    chain = analyst.get("/v1/analytics/chain?date=2026-08-01").json()
    assert len(chain["multi_store_skus"]) == 1
    k1_chain = chain["multi_store_skus"][0]
    assert k1_chain["sku_id"] == "K1"
    assert k1_chain["store_count"] == 2
    assert k1_chain["store_ids"] == ["ST1", "ST2"]
    assert k1_chain["mean_confidence"] == 0.85
    assert k1_chain["hypothesis_label"] == "possible chain-level cause (hypothesis)"
