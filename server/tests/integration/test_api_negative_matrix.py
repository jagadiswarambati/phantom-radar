"""Comprehensive negative-test matrix across EVERY FastAPI route (Prompt 12 T5)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from alembic import command
from alembic.config import Config
from app.domain.models import SourceKind
from app.domain.scope import Role
from app.main import create_app
from app.repositories.orm import StoreORM
from app.repositories.sqlite import create_session_factory
from app.services.access_service import AccessService
from app.settings import Settings
from cli.create_admin import create_admin_interactive
from fastapi import FastAPI
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from pydantic import BaseModel

CSRF_HEADERS = {
    "Origin": "http://localhost:3000",
    "X-Requested-With": "XMLHttpRequest",
}

PUBLIC_GET_ROUTES: frozenset[str] = frozenset({"/healthz", "/readyz"})
PUBLIC_AUTH_POST_ROUTES: frozenset[str] = frozenset(
    {
        "/v1/auth/login",
        "/v1/auth/logout",
        "/v1/auth/signup",
        "/v1/auth/access-requests",
        "/v1/auth/password-reset/confirm",
    }
)
MANAGER_FORBIDDEN_ROUTES: frozenset[str] = frozenset(
    {
        "/v1/auth/invites",
        "/v1/auth/access-requests/{request_id}/approve",
        "/v1/auth/access-requests/{request_id}/deny",
        "/v1/auth/password-reset/issue",
        "/v1/insights/systemic-queue",
        "/v1/datasets",
        "/v1/datasets/{dataset_id}",
        "/v1/datasets/{dataset_id}/runs",
        "/v1/runs/{run_id}",
        "/v1/runs/{run_id}/lists",
        "/v1/runs/{run_id}/cancel",
    }
)


def _setup_matrix_app(
    tmp_path: Path, *, max_body_bytes: int = 1024
) -> tuple[FastAPI, TestClient, TestClient, TestClient]:
    db_path = tmp_path / f"matrix_{max_body_bytes}.db"
    db_url = f"sqlite:///{db_path.as_posix()}"
    server_dir = Path(__file__).resolve().parents[2]
    cfg = Config(str(server_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(server_dir / "migrations"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(cfg, "head")
    sf = create_session_factory(db_url)

    from datetime import UTC, datetime

    now = datetime.now(UTC)
    with sf() as db:
        db.add_all(
            [
                StoreORM(
                    store_id="S001",
                    name="One",
                    store_format="Market",
                    region="North",
                    timezone="Asia/Kolkata",
                    source=str(SourceKind.SYNTHETIC),
                    created_at=now,
                ),
                StoreORM(
                    store_id="S002",
                    name="Two",
                    store_format="Hyper",
                    region="South",
                    timezone="Asia/Kolkata",
                    source=str(SourceKind.SYNTHETIC),
                    created_at=now,
                ),
            ]
        )
        db.commit()

    prompts = iter(["mtx_admin"])
    admin_pw = "Matrix!Admin#Secret99"
    secrets = iter([admin_pw, admin_pw])
    admin_u = create_admin_interactive(
        sf,
        prompt_fn=lambda _p: next(prompts),
        secret_fn=lambda _p: next(secrets),
        source=SourceKind.SYNTHETIC,
    )
    svc = AccessService(sf)
    inv = svc.create_invite(
        actor_user_id=admin_u.user_id,
        role=Role.STORE_MANAGER,
        store_ids=("S001",),
        source=SourceKind.SYNTHETIC,
    )
    mgr_pw = "Matrix!Manager#Secret99"
    svc.signup_with_invite(
        username="mtx_mgr",
        password=mgr_pw,
        invite_code=inv.raw_code,
        source=SourceKind.SYNTHETIC,
    )

    settings = Settings.model_validate(
        {
            "APP_ENV": "test",
            "DATABASE_URL": db_url,
            "SESSION_SECRET": "super-secret-session-test-key-0123456789",
            "ALLOWED_ORIGINS": "http://localhost:3000",
            "COOKIE_SECURE": False,
            "REQUEST_MAX_BODY_BYTES": max_body_bytes,
        }
    )
    app = create_app(settings, session_factory=sf)
    anon = TestClient(app)
    admin_client = TestClient(app)
    mgr_client = TestClient(app)
    assert (
        admin_client.post(
            "/v1/auth/login",
            json={"username": "mtx_admin", "password": admin_pw},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    assert (
        mgr_client.post(
            "/v1/auth/login",
            json={"username": "mtx_mgr", "password": mgr_pw},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    return app, anon, admin_client, mgr_client


def _render_target(
    route_path: str,
    *,
    store_id: str = "S001",
    candidate_id: str = "cand_nonexistent",
) -> str:
    rendered = (
        route_path.replace("{store_id}", store_id)
        .replace("{request_id}", "req_nonexistent")
        .replace("{candidate_id}", candidate_id)
        .replace("{verdict_id}", "verd_nonexistent")
        .replace("{run_id}", "drun_nonexistent")
        .replace("{job_id}", "job_nonexistent")
        .replace("{dataset_id}", "ds_nonexistent")
    )
    if rendered == "/v1/dates":
        return f"/v1/dates?store_id={store_id}"
    if rendered == "/v1/lists":
        return f"/v1/lists?store_id={store_id}&date=2026-09-10"
    if rendered == "/v1/series":
        return f"/v1/series?store_id={store_id}&sku_id=SKU001&end_date=2026-09-10"
    if rendered == "/v1/insights/blind-spots":
        return f"/v1/insights/blind-spots?store_id={store_id}"
    return rendered


def _minimal_valid_payload(route_path: str) -> dict[str, Any]:
    samples: dict[str, dict[str, Any]] = {
        "/v1/auth/login": {"username": "x", "password": "y"},
        "/v1/auth/signup": {
            "username": "newu",
            "password": "Strong!Pass#99",
            "invite_code": "12345678",
        },
        "/v1/auth/access-requests": {"username": "newu", "note": "need access"},
        "/v1/auth/password-reset/confirm": {"token": "12345678", "new_password": "Strong!Pass#99"},
        "/v1/auth/invites": {"role": "store_manager", "store_ids": ["S001"]},
        "/v1/auth/access-requests/{request_id}/approve": {
            "role": "store_manager",
            "store_ids": ["S001"],
        },
        "/v1/auth/password-reset/issue": {"username": "mtx_mgr"},
        "/v1/stores/{store_id}/verdicts": {
            "sku_id": "SKU001",
            "verdict_date": "2026-09-10",
            "reason_code": "shelf_fine",
            "idempotency_key": "k-1234",
        },
        "/v1/impact/recalculate": {"scope_mode": "chain"},
        "/v1/admin/uploads": {"filename": "a.csv", "content_text": "date,store_id\n"},
        "/v1/admin/config-versions": {"payload": {"k": 1}},
        "/v1/admin/run-detect-now": {"use_sample": True},
        "/v1/datasets/{dataset_id}/runs": {"config_name": "default"},
    }
    return dict(samples.get(route_path, {}))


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


def test_every_endpoint_negative_matrix(tmp_path: Path) -> None:
    """Every route enforces auth, role, store, malformed, oversize, and extra=forbid."""
    app, anon, admin, mgr = _setup_matrix_app(tmp_path, max_body_bytes=1024)
    routes = _iter_api_routes(app)
    assert len(routes) >= 30

    oversize_raw = '{"x":"' + ("A" * 2048) + '"}'

    for route in routes:
        # 1. Verify response_model forbids extra fields if it is a Pydantic BaseModel
        if isinstance(route.response_model, type) and issubclass(route.response_model, BaseModel):
            assert route.response_model.model_config.get("extra") == "forbid", (
                f"{route.path} response_model missing extra='forbid'"
            )

        body_field = route.dependant.body_params[0] if route.dependant.body_params else None
        if body_field is not None:
            ann = body_field.field_info.annotation
            if isinstance(ann, type) and issubclass(ann, BaseModel):
                assert ann.model_config.get("extra") == "forbid", (
                    f"{route.path} request body {ann.__name__} missing extra='forbid'"
                )

        for method in sorted(route.methods or ()):
            if method in {"HEAD", "OPTIONS"}:
                continue

            target_s1 = _render_target(route.path, store_id="S001")
            target_s2 = _render_target(route.path, store_id="S002")
            headers = CSRF_HEADERS if method in {"POST", "PUT", "PATCH", "DELETE"} else {}

            # 2. No session check
            if route.path in PUBLIC_GET_ROUTES:
                r_pub = anon.request(method, target_s1)
                assert r_pub.status_code == 204
                assert r_pub.content == b""
            elif route.path not in PUBLIC_AUTH_POST_ROUTES:
                r_anon = anon.request(method, target_s1, json={}, headers=headers)
                assert r_anon.status_code == 401, f"{method} {route.path} allowed anon"
                assert set(r_anon.json().keys()) == {"detail"}

            # 3. Wrong role check (store manager -> admin / HQ routes must return 403)
            if route.path.startswith("/v1/admin") or route.path in MANAGER_FORBIDDEN_ROUTES:
                r_role = mgr.request(method, target_s1, json={}, headers=headers)
                assert r_role.status_code == 403, f"{method} {route.path} allowed wrong role"

            # 4. Wrong store check (S001-scoped manager requesting S002 -> 403)
            if "{store_id}" in route.path or route.path in {
                "/v1/dates",
                "/v1/lists",
                "/v1/series",
                "/v1/insights/blind-spots",
            }:
                r_store = mgr.request(
                    method,
                    target_s2,
                    json=_minimal_valid_payload(route.path) if body_field is not None else None,
                    headers=headers,
                )
                assert r_store.status_code == 403, f"{method} {route.path} leaked S002"

            # 5. Malformed request check (bad query/path on GET or malformed JSON on mutations)
            if method == "GET" and "{candidate_id}" in route.path:
                bad_target = _render_target(route.path, store_id="S001", candidate_id="BAD;ID")
                r_bad_q = admin.get(bad_target)
                assert r_bad_q.status_code == 422, f"{method} {route.path} accepted invalid ID"
                assert set(r_bad_q.json().keys()) == {"detail"}
            elif method == "GET" and any(q.name == "limit" for q in route.dependant.query_params):
                sep = "&" if "?" in target_s1 else "?"
                r_cap = admin.get(f"{target_s1}{sep}limit=99999")
                assert r_cap.status_code == 422, f"{method} {route.path} exceeded pagination cap"
                assert set(r_cap.json().keys()) == {"detail"}
            elif method == "GET" and route.path in {
                "/v1/dates",
                "/v1/lists",
                "/v1/series",
                "/v1/insights/blind-spots",
            }:
                bad_target = _render_target(route.path, store_id="BAD;STORE")
                r_bad_q = admin.get(bad_target)
                assert r_bad_q.status_code == 422, f"{method} {route.path} accepted invalid ID"
                assert set(r_bad_q.json().keys()) == {"detail"}

            if method in {"POST", "PUT", "PATCH", "DELETE"}:
                mut_client = anon if route.path in PUBLIC_AUTH_POST_ROUTES else admin
                r_malformed = mut_client.request(
                    method,
                    target_s1,
                    content=b"{malformed-json",
                    headers={**CSRF_HEADERS, "Content-Type": "application/json"},
                )
                if body_field is not None:
                    assert r_malformed.status_code == 422, (
                        f"{method} {route.path} did not reject malformed JSON"
                    )
                    assert set(r_malformed.json().keys()) == {"detail"}

                # 6. Oversize body check (exceeds 1024-byte test cap -> 413)
                r_big = mut_client.request(
                    method,
                    target_s1,
                    content=oversize_raw.encode("utf-8"),
                    headers={**CSRF_HEADERS, "Content-Type": "application/json"},
                )
                assert r_big.status_code == 413, f"{method} {route.path} allowed oversize body"
                assert set(r_big.json().keys()) == {"detail"}

            # 7. Unknown field rejection (`extra='forbid'` -> 422)
            if body_field is not None:
                with_extra = _minimal_valid_payload(route.path)
                with_extra["unexpected_unknown_field_xyz"] = "evil"
                client_for_req = (
                    admin
                    if (
                        route.path.startswith("/v1/admin") or route.path in MANAGER_FORBIDDEN_ROUTES
                    )
                    else mgr
                )
                r_extra = client_for_req.request(
                    method, target_s1, json=with_extra, headers=CSRF_HEADERS
                )
                assert r_extra.status_code == 422, (
                    f"{method} {route.path} did not reject unknown field"
                )
                assert set(r_extra.json().keys()) == {"detail"}
