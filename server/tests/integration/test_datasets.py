"""Integration tests for Prompt 13B: dataset upload, separation, determinism, and hostility."""

from __future__ import annotations

import hashlib
import shutil
import subprocess
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq
import pytest
from alembic import command
from alembic.config import Config
from app.domain.models import DatasetRunStatus, SourceKind, User
from app.domain.scope import Role, Scope
from app.main import create_app
from app.repositories.sqlite import SQLAlchemyAuthRepository, create_session_factory
from app.security.passwords import hash_password
from app.services.dataset_service import DatasetService
from app.settings import Settings
from cli.submit import run_submit
from fastapi.testclient import TestClient

CSRF_HEADERS = {
    "Origin": "http://localhost:3000",
    "X-Requested-With": "XMLHttpRequest",
}


def _file_sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _build_multipart_body(
    *,
    boundary: str,
    files: dict[str, tuple[str, bytes, str]],
    fields: dict[str, str] | None = None,
) -> tuple[bytes, dict[str, str]]:
    chunks: list[bytes] = []
    b_bytes = boundary.encode("ascii")
    for k, v in (fields or {}).items():
        chunks.append(
            b"--"
            + b_bytes
            + b'\r\nContent-Disposition: form-data; name="'
            + k.encode("utf-8")
            + b'"\r\n\r\n'
            + v.encode("utf-8")
            + b"\r\n"
        )
    for field_name, (filename, content, mime) in files.items():
        chunks.append(
            b"--"
            + b_bytes
            + b'\r\nContent-Disposition: form-data; name="'
            + field_name.encode("utf-8")
            + b'"; filename="'
            + filename.encode("utf-8")
            + b'"\r\nContent-Type: '
            + mime.encode("ascii")
            + b"\r\n\r\n"
            + content
            + b"\r\n"
        )
    chunks.append(b"--" + b_bytes + b"--\r\n")
    body = b"".join(chunks)
    headers = {
        **CSRF_HEADERS,
        "Content-Type": f"multipart/form-data; boundary={boundary}",
    }
    return body, headers


def _setup_app(
    tmp_path: Path,
    *,
    max_upload_mb: float = 50.0,
) -> tuple[str, Path, TestClient, TestClient, TestClient]:
    db_path = tmp_path / "datasets.db"
    db_url = f"sqlite:///{db_path.as_posix()}"
    server_dir = Path(__file__).resolve().parents[2]
    cfg = Config(str(server_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(server_dir / "migrations"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(cfg, "head")
    sf = create_session_factory(db_url)

    now = datetime(2026, 9, 10, 9, 0, tzinfo=UTC)
    with sf() as db:
        from app.repositories.orm import StoreORM

        db.add(
            StoreORM(
                store_id="S001",
                name="Seed Store 1",
                store_format="Market",
                region="North",
                timezone="Asia/Kolkata",
                source=str(SourceKind.SYNTHETIC),
                created_at=now,
            )
        )
        db.commit()

    auth = SQLAlchemyAuthRepository(sf)
    for uid, uname, role in [
        ("usr_ds_admin", "ds_admin", Role.ADMIN),
        ("usr_ds_mgr", "ds_mgr", Role.STORE_MANAGER),
        ("usr_ds_an", "ds_an", Role.REGIONAL_ANALYST),
    ]:
        auth.create_user(
            User(
                user_id=uid,
                username=uname,
                password_hash=hash_password("Dataset!Pass#1234"),
                role=role,
                is_active=True,
                source=SourceKind.SYNTHETIC,
                created_at=now,
            ),
            store_ids=("S001",),
        )

    data_dir = tmp_path / "data_parquet"
    data_dir.mkdir(parents=True, exist_ok=True)
    settings = Settings.model_validate(
        {
            "APP_ENV": "test",
            "DEBUG": "false",
            "UVICORN_RELOAD": "false",
            "DATABASE_URL": db_url,
            "SESSION_SECRET": "dataset-test-secret-over-32-bytes-long-ok",
            "DATA_DIR": str(data_dir),
            "ALLOWED_ORIGINS": "http://localhost:3000",
            "MAX_UPLOAD_MB": max_upload_mb,
        }
    )
    app = create_app(settings, session_factory=sf)
    admin_c = TestClient(app)
    mgr_c = TestClient(app)
    an_c = TestClient(app)
    for client, uname in [(admin_c, "ds_admin"), (mgr_c, "ds_mgr"), (an_c, "ds_an")]:
        assert (
            client.post(
                "/v1/auth/login",
                json={"username": uname, "password": "Dataset!Pass#1234"},
                headers=CSRF_HEADERS,
            ).status_code
            == 200
        )
    return db_url, data_dir, admin_c, mgr_c, an_c


def _make_sample_csv_bytes(
    *,
    start: date = date(2026, 8, 10),
    n_days: int = 24,
    stores: tuple[str, ...] = ("DS1", "DS2"),
    n_skus: int = 22,
    phantom_sku: str = "SKU01",
    phantom_start: date = date(2026, 8, 25),
) -> bytes:
    rng = np.random.default_rng(1302)
    lines = ["date,store_id,sku_id,units_sold,on_hand_eod,on_promo"]
    for i in range(n_days):
        d = start + timedelta(days=i)
        for sid in stores:
            for k in range(1, n_skus + 1):
                kid = f"SKU{k:02d}"
                if kid == phantom_sku and d >= phantom_start:
                    sold, oh = 0, 7
                else:
                    sold = int(
                        max(
                            1 if k <= 3 and d >= start + timedelta(days=n_days - 3) else 0,
                            rng.poisson(2.5),
                        )
                    )
                    oh = int(rng.integers(3, 18))
                lines.append(f"{d.isoformat()},{sid},{kid},{sold},{oh},0")
    return ("\n".join(lines) + "\n").encode("utf-8")


def test_separation_competition_path_untouched_and_gitignore(tmp_path: Path) -> None:
    """`cli.submit --sample` stays byte-identical after upload+run; uploads git-ignored."""
    repo_root = Path(__file__).resolve().parents[3]
    out_before = tmp_path / "submit_before"
    out_after = tmp_path / "submit_after"
    out_before.mkdir(parents=True, exist_ok=True)
    out_after.mkdir(parents=True, exist_ok=True)
    run_submit(
        out_dir=out_before,
        test_output_path=out_before / "R1_predictions.csv",
        use_sample=True,
        run_official_eval=False,
    )
    before_sha = _file_sha256(out_before / "R1_predictions.csv")

    _db_url, data_dir, admin_c, _mgr_c, _an_c = _setup_app(tmp_path)
    csv_bytes = _make_sample_csv_bytes()
    body, hdrs = _build_multipart_body(
        boundary="----PRBoundaryA",
        files={"observations": ("obs.csv", csv_bytes, "text/csv")},
        fields={"name": "product-path-sep-test"},
    )
    up = admin_c.post("/v1/datasets", content=body, headers=hdrs)
    assert up.status_code == 201
    ds_id = up.json()["dataset_id"]

    run_res = admin_c.post(
        f"/v1/datasets/{ds_id}/runs",
        json={"config_name": "default", "background": True},
        headers=CSRF_HEADERS,
    )
    assert run_res.status_code == 201
    run_id = run_res.json()["run_id"]
    run_detail = admin_c.get(f"/v1/runs/{run_id}").json()
    assert run_detail["status"] == "done"
    assert run_detail["accuracy_status"] == "accuracy unmeasured"
    assert run_detail["precision_at_20"] is None

    # Competition path re-run MUST produce byte-identical output and never read uploads
    run_submit(
        out_dir=out_after,
        test_output_path=out_after / "R1_predictions.csv",
        use_sample=True,
        run_official_eval=False,
    )
    after_sha = _file_sha256(out_after / "R1_predictions.csv")
    assert before_sha == after_sha

    # Verify `.gitignore` covers DATA_DIR/uploads/<sha256>/ and repo uploads folder
    git_bin = shutil.which("git") or "git"
    upload_probe = (
        repo_root / "data" / "parquet" / "uploads" / up.json()["sha256"] / "observations.parquet"
    )
    chk = subprocess.run(  # noqa: S603
        [git_bin, "-C", str(repo_root), "check-ignore", "-v", str(upload_probe)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert chk.returncode == 0, f"Upload path is NOT git-ignored: {chk.stdout} {chk.stderr}"
    st = subprocess.run(  # noqa: S603
        [git_bin, "-C", str(repo_root), "status", "--short"],
        capture_output=True,
        text=True,
        check=False,
    )
    assert "uploads/" not in st.stdout
    assert str(data_dir) != str(repo_root / "data" / "raw")


def test_idempotent_upload_reproducible_runs_and_asof_truncation(tmp_path: Path) -> None:
    """Same upload reuses dataset; same config reuses result_hash; truncated matches."""
    db_url, _data_dir, admin_c, _mgr_c, _an_c = _setup_app(tmp_path)
    full_csv = _make_sample_csv_bytes(start=date(2026, 8, 10), n_days=24)

    body1, hdrs1 = _build_multipart_body(
        boundary="----PRBoundaryB",
        files={"observations": ("evil_../../path/obs.csv", full_csv, "text/csv")},
        fields={"name": "v1-full"},
    )
    r1 = admin_c.post("/v1/datasets", content=body1, headers=hdrs1)
    assert r1.status_code == 201
    ds1 = r1.json()
    assert ds1["idempotent_replay"] is False

    # Same bytes uploaded again -> same dataset_id and sha256, zero duplicate
    body2, hdrs2 = _build_multipart_body(
        boundary="----PRBoundaryB2",
        files={"observations": ("renamed_same_bytes.csv", full_csv, "text/csv")},
    )
    r2 = admin_c.post("/v1/datasets", content=body2, headers=hdrs2)
    assert r2.status_code == 201
    ds2 = r2.json()
    assert ds2["idempotent_replay"] is True
    assert ds2["dataset_id"] == ds1["dataset_id"]
    assert ds2["sha256"] == ds1["sha256"]
    assert len(admin_c.get("/v1/datasets").json()["items"]) == 1

    # Trigger run -> done with deterministic result_hash
    run1 = admin_c.post(
        f"/v1/datasets/{ds1['dataset_id']}/runs",
        json={"config_name": "default", "background": True},
        headers=CSRF_HEADERS,
    )
    assert run1.status_code == 201
    run1_done = admin_c.get(f"/v1/runs/{run1.json()['run_id']}").json()
    assert run1_done["status"] == "done"
    assert run1_done["result_hash"]

    # Requesting identical `(dataset, config, code_version, as_of)` returns existing finished run
    run2 = admin_c.post(
        f"/v1/datasets/{ds1['dataset_id']}/runs",
        json={"config_name": "default", "background": True},
        headers=CSRF_HEADERS,
    )
    assert run2.status_code == 201
    assert run2.json()["idempotent_replay"] is True
    assert run2.json()["run_id"] == run1_done["run_id"]
    assert run2.json()["result_hash"] == run1_done["result_hash"]

    # Run a different config cleanly -> fresh execution with deterministic result_hash
    run_strict = admin_c.post(
        f"/v1/datasets/{ds1['dataset_id']}/runs",
        json={"config_name": "strict", "background": True},
        headers=CSRF_HEADERS,
    )
    assert run_strict.status_code == 201
    assert run_strict.json()["idempotent_replay"] is False

    # Re-executing the same run logic independently yields identical result_hash
    sf = create_session_factory(db_url)
    svc = DatasetService(sf)
    admin_scope = Scope(
        user_id="usr_ds_admin", role=Role.ADMIN, allowed_store_ids=frozenset({"S001"})
    )
    from app.services.dataset_service import (
        _deterministic_result_hash,
        compute_engine_code_version,
        resolve_named_config,
    )

    _cn, _cfg, c_hash = resolve_named_config("default")
    items_all = svc.list_run_lists(admin_scope, run_id=run1_done["run_id"], limit=200)
    recomputed_hash = _deterministic_result_hash(
        dataset_sha256=ds1["sha256"],
        config_hash=c_hash,
        code_version=compute_engine_code_version(),
        as_of_from=None,
        as_of_to=None,
        items=[
            # Convert schema back? No, query repo directly through service list
            it
            for it in svc._ds_repo.list_all_run_results(admin_scope, run_id=run1_done["run_id"])
        ],
    )
    assert recomputed_hash == run1_done["result_hash"]
    assert len(items_all) > 0

    # As-of equality test: truncated ending 2026-08-31 matches all D <= 2026-09-01
    trunc_cutoff = date(2026, 8, 31)
    trunc_rows = ["date,store_id,sku_id,units_sold,on_hand_eod,on_promo"]
    for raw_line in full_csv.decode("utf-8").splitlines()[1:]:
        d_str = raw_line.split(",", 1)[0]
        if date.fromisoformat(d_str) <= trunc_cutoff:
            trunc_rows.append(raw_line)
    trunc_csv = ("\n".join(trunc_rows) + "\n").encode("utf-8")

    b_tr, h_tr = _build_multipart_body(
        boundary="----PRBoundaryTrunc",
        files={"observations": ("trunc.csv", trunc_csv, "text/csv")},
        fields={"name": "v1-trunc"},
    )
    ds_tr = admin_c.post("/v1/datasets", content=b_tr, headers=h_tr).json()
    run_tr_trigger = admin_c.post(
        f"/v1/datasets/{ds_tr['dataset_id']}/runs",
        json={"config_name": "default", "background": True},
        headers=CSRF_HEADERS,
    ).json()
    run_tr = admin_c.get(f"/v1/runs/{run_tr_trigger['run_id']}").json()
    assert run_tr["status"] == "done"

    for check_d in ("2026-08-29", "2026-08-30", "2026-08-31", "2026-09-01"):
        for sid in ("DS1", "DS2"):
            full_list = admin_c.get(
                f"/v1/runs/{run1_done['run_id']}/lists?date={check_d}&store_id={sid}&limit=50"
            ).json()["items"]
            trunc_list = admin_c.get(
                f"/v1/runs/{run_tr['run_id']}/lists?date={check_d}&store_id={sid}&limit=50"
            ).json()["items"]
            sig_full = [
                (x["date"], x["store_id"], x["sku_id"], x["rank"], x["score"], x["reason"])
                for x in full_list
            ]
            sig_trunc = [
                (x["date"], x["store_id"], x["sku_id"], x["rank"], x["score"], x["reason"])
                for x in trunc_list
            ]
            assert sig_trunc == sig_full, f"As-of mismatch on {check_d} / {sid}"


def test_hostile_files_rejected_and_rbac_enforced(tmp_path: Path) -> None:
    """Hostile uploads are rejected before permanent storage and non-admins receive 403."""
    _db_url, data_dir, admin_c, mgr_c, an_c = _setup_app(tmp_path, max_upload_mb=0.1)
    uploads_root = data_dir / "uploads"

    # RBAC: manager and analyst get 403 on every dataset/run endpoint
    valid_csv = _make_sample_csv_bytes(n_days=10)
    b_ok, h_ok = _build_multipart_body(
        boundary="----PRRBAC",
        files={"observations": ("obs.csv", valid_csv, "text/csv")},
    )
    for client in (mgr_c, an_c):
        assert client.post("/v1/datasets", content=b_ok, headers=h_ok).status_code == 403
        assert client.get("/v1/datasets").status_code == 403
        assert client.get("/v1/datasets/ds_1234").status_code == 403
        assert (
            client.post(
                "/v1/datasets/ds_1234/runs",
                json={"config_name": "default"},
                headers=CSRF_HEADERS,
            ).status_code
            == 403
        )
        assert client.get("/v1/runs/drun_1234").status_code == 403
        assert client.get("/v1/runs/drun_1234/lists?date=&store_id=").status_code == 403
        assert client.post("/v1/runs/drun_1234/cancel", headers=CSRF_HEADERS).status_code == 403

    # 1. Renamed executable (MZ header)
    b_exe, h_exe = _build_multipart_body(
        boundary="----PRExe",
        files={
            "observations": ("evil.csv", b"MZ\x90\x00\x03\x00date,store_id,sku_id\n", "text/csv")
        },
    )
    assert admin_c.post("/v1/datasets", content=b_exe, headers=h_exe).status_code == 422

    # 2. ZIP archive disguised as .csv
    b_zip, h_zip = _build_multipart_body(
        boundary="----PRZip",
        files={"observations": ("archive.csv", b"PK\x03\x04\x14\x00\x00\x00fakezip", "text/csv")},
    )
    assert admin_c.post("/v1/datasets", content=b_zip, headers=h_zip).status_code == 422

    # 3. Oversize file exceeding MAX_UPLOAD_MB (~100 KiB limit -> send 250 KiB)
    big_bytes = b"date,store_id,sku_id,units_sold,on_hand_eod,on_promo\n" + (
        b"2026-09-01,S1,K1,1,5,0\n" * 12_000
    )
    b_big, h_big = _build_multipart_body(
        boundary="----PRBig",
        files={"observations": ("huge.csv", big_bytes, "text/csv")},
    )
    assert admin_c.post("/v1/datasets", content=b_big, headers=h_big).status_code == 413

    # 4. Parquet with wrong column types (`units_sold` is string)
    bad_pq_path = tmp_path / "bad_types.parquet"
    pq.write_table(
        pa.table(
            {
                "date": pa.array([date(2026, 9, 1)], type=pa.date32()),
                "store_id": pa.array(["S1"], type=pa.string()),
                "sku_id": pa.array(["K1"], type=pa.string()),
                "units_sold": pa.array(["not-a-number"], type=pa.string()),
                "on_hand_eod": pa.array([5], type=pa.int64()),
                "on_promo": pa.array([0], type=pa.int64()),
            }
        ),
        bad_pq_path,
    )
    b_pq, h_pq = _build_multipart_body(
        boundary="----PRBadPq",
        files={
            "observations": ("bad.parquet", bad_pq_path.read_bytes(), "application/octet-stream")
        },
    )
    res_pq = admin_c.post("/v1/datasets", content=b_pq, headers=h_pq)
    assert res_pq.status_code == 422
    assert "invalid type" in res_pq.json()["detail"].lower()

    # 5. CSV with duplicate keys
    dup_csv = (
        b"date,store_id,sku_id,units_sold,on_hand_eod,on_promo\n"
        b"2026-09-01,S1,K1,3,8,0\n"
        b"2026-09-01,S1,K1,4,8,0\n"
        b"2026-09-02,S1,K1,2,6,0\n"
    )
    b_dup, h_dup = _build_multipart_body(
        boundary="----PRDup",
        files={"observations": ("dup.csv", dup_csv, "text/csv")},
    )
    assert admin_c.post("/v1/datasets", content=b_dup, headers=h_dup).status_code == 422

    # Ensure zero rejected uploads were permanently stored under DATA_DIR/uploads/
    assert not uploads_root.exists() or list(uploads_root.iterdir()) == []


def test_cold_start_low_evidence_labels_cancel_and_restart_resume(tmp_path: Path) -> None:
    """Cold start marks `low_evidence`, labels score with local_scorer, cancel & resume work."""
    db_url, _data_dir, admin_c, _mgr_c, _an_c = _setup_app(tmp_path)

    # 1. Cold-start dataset (only 4 days < min_history_days=14) -> `low_evidence`
    cold_csv = _make_sample_csv_bytes(start=date(2026, 9, 1), n_days=4, stores=("COLD1",), n_skus=6)
    b_cold, h_cold = _build_multipart_body(
        boundary="----PRCold",
        files={"observations": ("cold.csv", cold_csv, "text/csv")},
    )
    ds_cold = admin_c.post("/v1/datasets", content=b_cold, headers=h_cold).json()
    run_cold_trigger = admin_c.post(
        f"/v1/datasets/{ds_cold['dataset_id']}/runs",
        json={"config_name": "default", "background": True},
        headers=CSRF_HEADERS,
    ).json()
    run_cold = admin_c.get(f"/v1/runs/{run_cold_trigger['run_id']}").json()
    assert run_cold["status"] == "done"
    assert run_cold["accuracy_status"] == "accuracy unmeasured"
    assert run_cold["precision_at_20"] is None
    cold_items = admin_c.get(
        f"/v1/runs/{run_cold['run_id']}/lists?date=&store_id=&limit=50"
    ).json()["items"]
    assert len(cold_items) > 0
    assert all(it["evidence_status"] == "low_evidence" and it["score"] == 0.0 for it in cold_items)

    # 2. Mature dataset WITH uploaded labels -> `measured` precision@20 via local_scorer
    obs_csv = _make_sample_csv_bytes(
        start=date(2026, 8, 10),
        n_days=24,
        stores=("DS1", "DS2"),
        n_skus=22,
        phantom_sku="SKU01",
        phantom_start=date(2026, 8, 25),
    )
    label_lines = ["date,store_id,sku_id,label_type,episode_id"]
    for i in range(5):
        d_lab = date(2026, 8, 28) + timedelta(days=i)
        label_lines.append(f"{d_lab.isoformat()},DS1,SKU01,phantom,EP-TEST-1")
        label_lines.append(f"{d_lab.isoformat()},DS2,SKU01,phantom,EP-TEST-2")
    labels_csv = ("\n".join(label_lines) + "\n").encode("utf-8")

    b_lab, h_lab = _build_multipart_body(
        boundary="----PRLabels",
        files={
            "observations": ("obs_lab.csv", obs_csv, "text/csv"),
            "labels": ("truth.csv", labels_csv, "text/csv"),
        },
        fields={"name": "=MaliciousDatasetName"},
    )
    up_lab = admin_c.post("/v1/datasets", content=b_lab, headers=h_lab)
    assert up_lab.status_code == 201
    ds_lab = up_lab.json()
    assert ds_lab["has_labels"] is True
    assert not ds_lab["name"].startswith("=")

    # Test queued -> cancel + queued -> mid-run interrupt -> restart resume via DatasetService
    sf = create_session_factory(db_url)
    svc = DatasetService(sf)
    admin_scope = Scope(
        user_id="usr_ds_admin", role=Role.ADMIN, allowed_store_ids=frozenset({"S001"})
    )

    queued_run, _ = svc.trigger_run(
        scope=admin_scope, dataset_id=ds_lab["dataset_id"], config_name="default"
    )
    cancelled = admin_c.post(
        f"/v1/runs/{queued_run.run_id}/cancel",
        headers=CSRF_HEADERS,
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"

    # Re-trigger (allowed since previous was cancelled), interrupt after DS1, then resume
    resumable_run, _ = svc.trigger_run(
        scope=admin_scope, dataset_id=ds_lab["dataset_id"], config_name="default"
    )
    # Concurrent active run must be blocked with ActiveRunConflictError (409 via API)
    conflict = admin_c.post(
        f"/v1/datasets/{ds_lab['dataset_id']}/runs",
        json={"config_name": "strict", "background": True},
        headers=CSRF_HEADERS,
    )
    assert conflict.status_code == 409

    def _interrupt_after_first(sid: str) -> None:
        if sid == "DS1":
            raise RuntimeError("Simulated restart mid-run")

    with pytest.raises(RuntimeError, match="Simulated restart"):
        svc.execute_run(
            scope=admin_scope, run_id=resumable_run.run_id, on_store_done=_interrupt_after_first
        )

    mid = svc.get_run(admin_scope, run_id=resumable_run.run_id)
    assert mid.status == DatasetRunStatus.FAILED
    assert mid.summary.get("stores_completed") == ["DS1"]

    finished = svc.execute_run(scope=admin_scope, run_id=resumable_run.run_id)
    assert finished.status == DatasetRunStatus.DONE
    assert finished.progress == 1.0
    assert finished.accuracy_status == "measured"
    assert finished.precision_at_20 is not None and finished.precision_at_20 > 0.0
