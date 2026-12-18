"""Security tests for structured JSON logging, secret/PII logscan, and admin health counters."""

from __future__ import annotations

import io
import json
import logging
from datetime import UTC, datetime
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from app.domain.models import SourceKind, User
from app.domain.scope import Role
from app.logging import (
    APP_LOGGER_NAME,
    StructuredJsonFormatter,
    find_sensitive_leaks,
    log_structured_event,
)
from app.main import create_app
from app.repositories.orm import StoreORM
from app.repositories.sqlite import SQLAlchemyAuthRepository, create_session_factory
from app.security.passwords import hash_password
from app.settings import Settings
from fastapi.testclient import TestClient

CSRF_HEADERS = {
    "Origin": "http://localhost:3000",
    "X-Requested-With": "XMLHttpRequest",
}


def _build_logscan_app(tmp_path: Path) -> tuple[TestClient, TestClient, TestClient, dict[str, str]]:
    db_path = tmp_path / "logscan.db"
    db_url = f"sqlite:///{db_path.as_posix()}"
    server_dir = Path(__file__).resolve().parents[2]
    cfg = Config(str(server_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(server_dir / "migrations"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(cfg, "head")
    sf = create_session_factory(db_url)

    now = datetime(2026, 9, 10, 9, 0, tzinfo=UTC)
    with sf() as db:
        db.add(
            StoreORM(
                store_id="S001",
                name="Logscan Store 01",
                store_format="Market",
                region="North",
                timezone="Asia/Kolkata",
                source=str(SourceKind.SYNTHETIC),
                created_at=now,
            )
        )
        db.commit()

    admin_pw = "LogScan!Admin#Pass99"
    mgr_pw = "LogScan!Manager#Pass99"
    session_secret = "logscan-super-secret-value-at-least-32-chars"
    auth = SQLAlchemyAuthRepository(sf)
    auth.create_user(
        User(
            user_id="usr_ls_admin",
            username="log_admin",
            password_hash=hash_password(admin_pw),
            role=Role.ADMIN,
            is_active=True,
            source=SourceKind.SYNTHETIC,
            created_at=now,
        ),
        store_ids=("S001",),
    )
    auth.create_user(
        User(
            user_id="usr_ls_mgr",
            username="log_mgr",
            password_hash=hash_password(mgr_pw),
            role=Role.STORE_MANAGER,
            is_active=True,
            source=SourceKind.SYNTHETIC,
            created_at=now,
        ),
        store_ids=("S001",),
    )

    settings = Settings.model_validate(
        {
            "APP_ENV": "test",
            "DEBUG": "false",
            "UVICORN_RELOAD": "false",
            "DATABASE_URL": db_url,
            "SESSION_SECRET": session_secret,
            "ALLOWED_ORIGINS": "http://localhost:3000",
        }
    )
    app = create_app(settings, session_factory=sf)
    app.state.reports_dir = tmp_path / "reports"
    app.state.parquet_dir = tmp_path / "parquet"
    app.state.raw_store_dir = tmp_path / "raw_store"
    app.state.uploads_dir = tmp_path / "parquet" / "uploads"
    for d in (
        app.state.reports_dir,
        app.state.parquet_dir,
        app.state.raw_store_dir,
        app.state.uploads_dir,
    ):
        d.mkdir(parents=True, exist_ok=True)
    return (
        TestClient(app),
        TestClient(app),
        TestClient(app),
        {
            "admin_pw": admin_pw,
            "mgr_pw": mgr_pw,
            "session_secret": session_secret,
            "db_url": db_url,
        },
    )


def test_logscan_structured_logs_redacted_and_zero_secrets(tmp_path: Path) -> None:
    """Every emitted JSON log line has request_id and zero secret, token, or URI leaks."""
    anon, admin, mgr, creds = _build_logscan_app(tmp_path)
    buf = io.StringIO()
    capture_handler = logging.StreamHandler(buf)
    capture_handler.setFormatter(StructuredJsonFormatter())
    app_logger = logging.getLogger(APP_LOGGER_NAME)
    app_logger.addHandler(capture_handler)

    try:
        # 1. Auth failures: invalid login, unauthenticated access
        assert (
            anon.post(
                "/v1/auth/login",
                json={"username": "log_admin", "password": creds["admin_pw"] + "wrong"},
                headers={**CSRF_HEADERS, "X-Request-ID": "req_custom_trace_01"},
            ).status_code
            == 401
        )
        assert anon.get("/v1/admin/health").status_code == 401

        # 2. Successful logins + manager forbidden check on admin health
        admin_login = admin.post(
            "/v1/auth/login",
            json={"username": "log_admin", "password": creds["admin_pw"]},
            headers=CSRF_HEADERS,
        )
        assert admin_login.status_code == 200
        assert "X-Request-ID" in admin_login.headers
        session_cookie_val = admin_login.cookies.get("phantom_radar_session") or ""

        assert (
            mgr.post(
                "/v1/auth/login",
                json={"username": "log_mgr", "password": creds["mgr_pw"]},
                headers=CSRF_HEADERS,
            ).status_code
            == 200
        )
        assert mgr.get("/v1/admin/health").status_code == 403

        # 3. Admin creates invite, uploads CSV with 1 bad row (quarantine), runs detect-now
        inv = admin.post(
            "/v1/auth/invites",
            json={"role": "store_manager", "store_ids": ["S001"]},
            headers=CSRF_HEADERS,
        )
        assert inv.status_code == 201
        raw_invite_code = inv.json()["invite_code"]

        up = admin.post(
            "/v1/admin/uploads",
            json={
                "filename": "health_q.csv",
                "content_text": (
                    "date,store_id,sku_id,units_sold,on_hand,on_promo\n"
                    "2026-09-01,S001,SKU1,3,8,0\n"
                    "2026-09-02,S001,SKU1,bad_int,8,0\n"
                ),
                "override_gates": True,
                "override_reason": "logscan quarantine verification",
            },
            headers=CSRF_HEADERS,
        )
        assert up.status_code == 201

        det = admin.post(
            "/v1/admin/run-detect-now",
            json={"use_sample": True, "background": False},
            headers=CSRF_HEADERS,
        )
        assert det.status_code == 200

        # 4. Deliberately attempt logging sensitive patterns through helper -> must be redacted
        log_structured_event(
            "test.redaction_probe",
            message=(
                f"phantom_radar_session=abcSecretSession99 "
                f"password={creds['admin_pw']} "
                f"postgresql://user:supersecret@db.internal:5432/prod "
                f"$argon2id$v=19$m=65536,t=3,p=1$salt$hashvalue "
                f"user@example.com 10.20.30.40"
            ),
            fields={
                "password": creds["mgr_pw"],
                "database_url": creds["db_url"],
                "token": raw_invite_code,
                "authorization": "Bearer top_secret_bearer_token_1234",
            },
        )
    finally:
        app_logger.removeHandler(capture_handler)

    lines = [line for line in buf.getvalue().splitlines() if line.strip()]
    assert len(lines) >= 8
    forbidden_literals = [
        creds["admin_pw"],
        creds["mgr_pw"],
        creds["session_secret"],
        creds["db_url"],
        raw_invite_code,
        "supersecret",
        "top_secret_bearer_token_1234",
        "abcSecretSession99",
        "user@example.com",
        "10.20.30.40",
    ]
    if session_cookie_val:
        forbidden_literals.append(session_cookie_val)

    saw_custom_req_id = False
    for line in lines:
        parsed = json.loads(line)
        assert set(parsed.keys()) >= {
            "timestamp",
            "level",
            "logger",
            "request_id",
            "event",
            "message",
        }
        if parsed["request_id"] == "req_custom_trace_01":
            saw_custom_req_id = True
        leaks = find_sensitive_leaks(line)
        assert leaks == [], f"Secret-like pattern leaked into logs: {leaks} -> {line}"
        for lit in forbidden_literals:
            assert lit not in line, f"Sensitive literal leaked in log record: {line}"

    assert saw_custom_req_id is True

    # Self-check: verify `find_sensitive_leaks` catches synthetic bad log lines (fails on leaks)
    assert find_sensitive_leaks("connecting to postgresql://admin:secret@host/db") != []
    assert find_sensitive_leaks("session phantom_radar_session=rawtoken123456") != []
    assert find_sensitive_leaks("hash $argon2id$v=19$m=65536$abc$xyz") != []
    assert find_sensitive_leaks("password=SuperSecretPassword123") != []


def test_logscan_admin_health_counters_and_rbac(tmp_path: Path) -> None:
    """GET /v1/admin/health is admin-only and accurately reports operational counters."""
    anon, admin, mgr, creds = _build_logscan_app(tmp_path)

    assert anon.get("/v1/admin/health").status_code == 401
    assert (
        mgr.post(
            "/v1/auth/login",
            json={"username": "log_mgr", "password": creds["mgr_pw"]},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    assert mgr.get("/v1/admin/health").status_code == 403

    assert (
        admin.post(
            "/v1/auth/login",
            json={"username": "log_admin", "password": creds["admin_pw"]},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )
    assert (
        anon.post(
            "/v1/auth/login",
            json={"username": "log_admin", "password": "wrong-password-1"},
            headers=CSRF_HEADERS,
        ).status_code
        == 401
    )

    assert (
        admin.post(
            "/v1/admin/uploads",
            json={
                "filename": "health_q2.csv",
                "content_text": (
                    "date,store_id,sku_id,units_sold,on_hand,on_promo\n"
                    "2026-09-01,S001,SKU1,4,9,0\n"
                    "2026-09-02,S001,SKU1,2,7,0\n"
                    "2026-09-03,S001,SKU1,oops_nan,5,0\n"
                ),
                "override_gates": True,
                "override_reason": "count quarantine rate",
            },
            headers=CSRF_HEADERS,
        ).status_code
        == 201
    )
    assert (
        admin.post(
            "/v1/admin/run-detect-now",
            json={"use_sample": True, "background": False},
            headers=CSRF_HEADERS,
        ).status_code
        == 200
    )

    health = admin.get("/v1/admin/health")
    assert health.status_code == 200
    body = health.json()
    assert set(body.keys()) == {
        "requests",
        "failures",
        "auth_failures",
        "job_durations",
        "quarantine_rate",
    }
    assert body["requests"] >= 7
    assert body["failures"] >= 3
    assert body["auth_failures"] >= 3
    assert body["job_durations"]["count"] >= 1
    assert body["job_durations"]["avg_ms"] >= 0.0
    assert body["quarantine_rate"]["ingest_runs_count"] == 1
    assert body["quarantine_rate"]["total_rows_in"] == 3
    assert body["quarantine_rate"]["total_rows_quarantined"] == 1
    assert body["quarantine_rate"]["overall_rate"] == pytest.approx(1 / 3, abs=1e-4)
