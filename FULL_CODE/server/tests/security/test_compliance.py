"""Compliance tests: authz sweep, CORS, prod guard, hostile inputs, pure engine."""

from __future__ import annotations

import os
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from app.domain.models import SourceKind
from app.domain.scope import Role
from app.main import create_app
from app.repositories.orm import StoreORM
from app.repositories.sqlite import SQLAlchemyAuthRepository, create_session_factory
from app.services.access_service import AccessService
from app.services.ingest.safety import UploadSafetyError, resolve_safe_data_path
from app.settings import Settings
from cli.create_admin import create_admin_interactive
from fastapi import FastAPI
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from pydantic import ValidationError

PUBLIC_ALLOWED_ROUTES: frozenset[tuple[str, str]] = frozenset(
    {
        ("GET", "/healthz"),
        ("GET", "/readyz"),
        ("POST", "/v1/auth/login"),
        ("POST", "/v1/auth/logout"),
        ("POST", "/v1/auth/signup"),
        ("POST", "/v1/auth/access-requests"),
        ("POST", "/v1/auth/password-reset/confirm"),
    }
)

ORIGIN_HEADER = "http://localhost:3000"
CSRF_HEADERS = {
    "Origin": ORIGIN_HEADER,
    "X-Requested-With": "XMLHttpRequest",
}


def _make_app_and_users(
    tmp_path: Path,
) -> tuple[FastAPI, TestClient, TestClient, TestClient]:
    db_path = tmp_path / "compliance.db"
    db_url = f"sqlite:///{db_path.as_posix()}"
    server_dir = Path(__file__).resolve().parents[2]
    cfg = Config(str(server_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(server_dir / "migrations"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(cfg, "head")
    sf = create_session_factory(db_url)

    now = datetime.now(UTC)
    with sf() as db:
        db.add_all(
            [
                StoreORM(
                    store_id="S001",
                    name="Compliance One",
                    store_format="Market",
                    region="North",
                    timezone="Asia/Kolkata",
                    city_tier=1,
                    size_sqft=10000,
                    opening_date=None,
                    label_split="dev_labelled",
                    source=str(SourceKind.SYNTHETIC),
                    created_at=now,
                ),
                StoreORM(
                    store_id="S002",
                    name="Compliance Two",
                    store_format="Market",
                    region="South",
                    timezone="Asia/Kolkata",
                    city_tier=1,
                    size_sqft=10000,
                    opening_date=None,
                    label_split="dev_labelled",
                    source=str(SourceKind.SYNTHETIC),
                    created_at=now,
                ),
            ]
        )
        db.commit()

    prompts = iter(["comp_admin"])
    admin_pw = "Compliance!Admin#2026"
    secrets = iter([admin_pw, admin_pw])
    admin_user = create_admin_interactive(
        sf,
        prompt_fn=lambda _p: next(prompts),
        secret_fn=lambda _p: next(secrets),
        source=SourceKind.SYNTHETIC,
    )

    svc = AccessService(sf)
    issued = svc.create_invite(
        actor_user_id=admin_user.user_id,
        role=Role.STORE_MANAGER,
        store_ids=("S001",),
        source=SourceKind.SYNTHETIC,
    )
    mgr_pw = "Compliance!Manager#2026"
    svc.signup_with_invite(
        username="comp_mgr_s1",
        password=mgr_pw,
        invite_code=issued.raw_code,
        source=SourceKind.SYNTHETIC,
    )

    settings = Settings.model_validate(
        {
            "APP_ENV": "test",
            "DATABASE_URL": db_url,
            "SESSION_SECRET": "xK9$mP2qR7vL4nZ8wT5cB1yF6hJ3dN0s",
            "ALLOWED_ORIGINS": ORIGIN_HEADER,
            "COOKIE_SECURE": False,
        }
    )
    app = create_app(settings, session_factory=sf)
    _ = SQLAlchemyAuthRepository(sf)

    anon_client = TestClient(app)
    admin_client = TestClient(app)
    mgr_client = TestClient(app)

    assert (
        admin_client.post(
            "/v1/auth/login",
            json={"username": "comp_admin", "password": admin_pw},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    assert (
        mgr_client.post(
            "/v1/auth/login",
            json={"username": "comp_mgr_s1", "password": mgr_pw},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    return app, anon_client, admin_client, mgr_client


def _render_route_path(path: str) -> str:
    rendered = (
        path.replace("{store_id}", "S002")
        .replace("{request_id}", "req_nonexistent")
        .replace("{candidate_id}", "cand_nonexistent")
        .replace("{verdict_id}", "verd_nonexistent")
        .replace("{run_id}", "ing_nonexistent")
    )
    if rendered == "/v1/dates":
        return "/v1/dates?store_id=S002"
    if rendered == "/v1/lists":
        return "/v1/lists?store_id=S002&date=2026-08-01"
    if rendered == "/v1/series":
        return "/v1/series?store_id=S002&sku_id=SKU0001&end_date=2026-08-01"
    if rendered == "/v1/insights/blind-spots":
        return "/v1/insights/blind-spots?store_id=S002"
    return rendered


def _iter_api_routes(app: FastAPI) -> list[APIRoute]:
    collected: list[APIRoute] = []
    for route in app.routes:
        if isinstance(route, APIRoute):
            collected.append(route)
        elif hasattr(route, "effective_route_contexts"):
            for ctx in route.effective_route_contexts():
                orig = getattr(ctx, "original_route", None)
                if isinstance(orig, APIRoute):
                    collected.append(orig)
    return collected


def test_every_route_server_authorized_no_ui_dependency(tmp_path: Path) -> None:
    """R5: Enumerate every FastAPI route; verify anon gets 401 and wrong role/store gets 403."""
    app, anon, _admin, mgr = _make_app_and_users(tmp_path)
    api_routes = _iter_api_routes(app)
    assert len(api_routes) >= 30, "Expected all registered API routes."

    for route in api_routes:
        for method in sorted(route.methods or ()):
            if method in {"HEAD", "OPTIONS"}:
                continue
            key = (method, route.path)
            target = _render_route_path(route.path)
            if key in PUBLIC_ALLOWED_ROUTES:
                continue

            # Unauthenticated request must return 401 (even with CSRF headers).
            headers = CSRF_HEADERS if method in {"POST", "PUT", "PATCH", "DELETE"} else {}
            r_anon = anon.request(method, target, json={}, headers=headers)
            assert r_anon.status_code == 401, f"{key} allowed unauthenticated access"

            # Store-manager (only scoped to S001) calling S002 or admin routes must get 403.
            r_mgr = mgr.request(method, target, json={}, headers=headers)
            is_restricted_role_route = (
                route.path.startswith("/v1/auth/invites")
                or route.path.startswith("/v1/admin")
                or route.path == "/v1/insights/systemic-queue"
                or "access-requests" in route.path
                or "password-reset/issue" in route.path
            )
            if is_restricted_role_route:
                assert r_mgr.status_code == 403, f"{key} allowed non-admin/non-HQ role"
            if "{store_id}" in route.path or route.path == "/v1/insights/blind-spots":
                assert r_mgr.status_code == 403, f"{key} allowed out-of-scope store S002"


def test_cors_restricted_and_foreign_origin_blocked(tmp_path: Path) -> None:
    """R6: Foreign origins get no allow-origin header and fail state-changing CSRF checks."""
    _app, anon, _, _ = _make_app_and_users(tmp_path)
    preflight_bad = anon.options(
        "/v1/stores",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in {k.lower() for k in preflight_bad.headers}

    preflight_ok = anon.options(
        "/v1/stores",
        headers={
            "Origin": ORIGIN_HEADER,
            "Access-Control-Request-Method": "GET",
        },
    )
    assert preflight_ok.headers.get("access-control-allow-origin") == ORIGIN_HEADER
    assert preflight_ok.headers.get("access-control-allow-origin") != "*"
    assert preflight_ok.headers.get("access-control-allow-credentials") == "true"

    bad_post = anon.post(
        "/v1/auth/login",
        json={"username": "comp_admin", "password": "wrong"},
        headers={"Origin": "https://evil.example", "X-Requested-With": "XMLHttpRequest"},
    )
    assert bad_post.status_code == 403


def test_production_config_rejects_debug_reload_wildcard_and_weak_secret(tmp_path: Path) -> None:
    """R7: Production refuses debug/reload, weak SESSION_SECRET, wildcard CORS, or HTTP cookies."""
    base = {
        "APP_ENV": "production",
        "DATABASE_URL": f"sqlite:///{(tmp_path / 'p.db').as_posix()}",
        "SESSION_SECRET": "xK9$mP2qR7vL4nZ8wT5cB1yF6hJ3dN0s",
        "ALLOWED_ORIGINS": "https://radar.example.com",
        "COOKIE_SECURE": True,
        "DEBUG": False,
        "UVICORN_RELOAD": False,
    }
    valid_prod = Settings.model_validate(base)
    prod_app = create_app(valid_prod)
    assert prod_app.docs_url is None
    assert prod_app.redoc_url is None
    assert prod_app.openapi_url is None

    with pytest.raises(ValidationError):
        Settings.model_validate({**base, "DEBUG": True})
    with pytest.raises(ValidationError):
        Settings.model_validate({**base, "UVICORN_RELOAD": True})
    with pytest.raises(ValidationError):
        Settings.model_validate({**base, "COOKIE_SECURE": False})
    with pytest.raises(ValidationError):
        Settings.model_validate({**base, "ALLOWED_ORIGINS": "*"})
    with pytest.raises(ValidationError):
        Settings.model_validate(
            {
                **base,
                "SESSION_SECRET": "replace-with-32-plus-random-bytes-never-commit-real-value",
            }
        )
    with pytest.raises(ValidationError):
        Settings.model_validate({**base, "SESSION_SECRET": "a" * 40})


def test_hostile_inputs_validated_and_path_traversal_blocked(tmp_path: Path) -> None:
    """R9/R10: Hostile types, extra fields, SQL payloads, path traversal, and long headers fail."""
    _app, anon, admin, _ = _make_app_and_users(tmp_path)

    # Extra unknown field rejected
    assert (
        anon.post(
            "/v1/auth/login",
            json={"username": "u", "password": "p", "extra_field": 1},
            headers=CSRF_HEADERS,
        ).status_code
        == 422
    )
    # Wrong types rejected
    assert (
        anon.post(
            "/v1/auth/login",
            json={"username": ["list"], "password": 12345},
            headers=CSRF_HEADERS,
        ).status_code
        == 422
    )
    # SQL metacharacters & injection payloads never leak stack traces or succeed
    sql_payload = "' OR 1=1; DROP TABLE users;--"
    sqli_login = anon.post(
        "/v1/auth/login",
        json={"username": sql_payload, "password": sql_payload},
        headers=CSRF_HEADERS,
    )
    assert sqli_login.status_code == 401
    assert "traceback" not in sqli_login.text.lower()

    # Path & query validation on store_id / date / request_id
    # store_id fails closed (403 Scope denial or 422 Path regex); date/request_id return 422.
    assert admin.get("/v1/stores/S001;DROP TABLE/daily-list").status_code in {403, 422}
    assert admin.get("/v1/stores/S001/daily-list?date=1800-01-01").status_code == 422
    assert (
        admin.post(
            "/v1/auth/access-requests/bad;id/approve",
            json={"role": "store_manager", "store_ids": ["S001"]},
            headers=CSRF_HEADERS,
        ).status_code
        == 422
    )

    # Extremely long custom header rejected with 431
    long_hdr = anon.get("/healthz", headers={"X-Custom-Noise": "a" * 9000})
    assert long_hdr.status_code == 431

    # Path traversal containment helper blocks escapes
    data_root = tmp_path / "data_root"
    data_root.mkdir()
    assert resolve_safe_data_path(data_root, "sub/file.csv").is_relative_to(data_root.resolve())
    with pytest.raises(UploadSafetyError):
        resolve_safe_data_path(data_root, "../../etc/passwd")
    with pytest.raises(UploadSafetyError):
        resolve_safe_data_path(data_root, str(tmp_path / "outside.csv"))


def test_engine_runs_on_synthetic_sample_without_web_framework() -> None:
    """R12: Core engine runs in a clean Python process with zero web/ORM modules loaded."""
    server_dir = Path(__file__).resolve().parents[2]
    repo_root = server_dir.parent
    samples_dir = repo_root / "data" / "samples"
    code = "\n".join(
        [
            "import sys",
            "from pathlib import Path",
            "import duckdb, numpy as np",
            "from engine.config import EngineConfig",
            "from engine.demand import ChainSignalAccumulator",
            "from engine.pipeline import run_store_pipeline",
            f"obs_csv = str(Path(r'{samples_dir.as_posix()}') / 'observations_sample.csv')",
            "con = duckdb.connect(':memory:')",
            "dates = sorted({r[0] for r in con.execute("
            "'SELECT DISTINCT date FROM read_csv_auto(?)', [obs_csv]).fetchall()})",
            "skus = sorted({r[0] for r in con.execute("
            "'SELECT DISTINCT sku_id FROM read_csv_auto(?)', [obs_csv]).fetchall()})",
            "s0 = con.execute("
            "'SELECT DISTINCT store_id FROM read_csv_auto(?) ORDER BY 1 LIMIT 1', "
            "[obs_csv]).fetchone()[0]",
            "d_idx = {d: i for i, d in enumerate(dates)}",
            "k_idx = {k: i for i, k in enumerate(skus)}",
            "sales = np.full((len(skus), len(dates)), np.nan)",
            "stock = np.full((len(skus), len(dates)), np.nan)",
            "promo = np.zeros((len(skus), len(dates)), dtype=bool)",
            "rec = np.zeros((len(skus), len(dates)), dtype=bool)",
            "rows = con.execute("
            "'SELECT date, sku_id, units_sold, on_hand_eod, on_promo "
            "FROM read_csv_auto(?) WHERE store_id = ?', [obs_csv, s0]).fetchall()",
            "for d, k, u, oh, p in rows:",
            "    i, j = k_idx[k], d_idx[d]",
            "    sales[i, j], stock[i, j], promo[i, j], rec[i, j] = ("
            "float(u), float(oh), bool(p), True)",
            "cfg = EngineConfig()",
            "chain = ChainSignalAccumulator(dates=dates, sku_ids=skus, config=cfg)",
            "chain.add_store(store_format='Market', units_sold=sales, on_hand=stock, recorded=rec)",
            "res = run_store_pipeline(store_id=s0, store_format='Market', dates=dates, "
            "sku_ids=skus, units_sold=sales, on_hand=stock, on_promo=promo, "
            "recorded=rec, chain_signals=chain.build(), config=cfg)",
            "assert len(res.candidates) > 0",
            "forbidden = {'fastapi', 'starlette', 'uvicorn', 'sqlalchemy', 'app'}",
            "loaded = forbidden.intersection(sys.modules.keys())",
            "assert not loaded, f'Forbidden frameworks imported: {loaded}'",
            "print(f'pure_engine_ok candidates={len(res.candidates)}')",
        ]
    )
    proc = subprocess.run(  # noqa: S603 - fixed python executable running static script
        [sys.executable, "-c", code],
        cwd=str(server_dir),
        env={k: v for k, v in os.environ.items() if k != "SESSION_SECRET"},
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"stdout={proc.stdout}\nstderr={proc.stderr}"
    assert "pure_engine_ok" in proc.stdout
