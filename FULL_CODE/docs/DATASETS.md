# Phantom Radar — Dataset Upload & Re-Run Architecture (Product Path)

## 1. Two Strictly Separate Paths

| Path | Purpose | Storage / Source | Touches Uploads or App DB? |
|---|---|---|---|
| **PATH 1 — Competition Submission** (`python -m cli.submit`) | Reproduce `submission/R1_predictions.csv` from the official R1 pack (and as-of subsets) | Reads directly from `RAW_DATA_DIR` (or `data/samples` in CI `--sample`) | **Never.** Never reads `DATA_DIR/uploads/` or database tables. |
| **PATH 2 — Product Dataset Uploads & Re-Runs** (`/v1/datasets`, `/v1/runs`) | Admin uploads daily tables, validates against `schema_map.yaml`, runs pure engine & compares versions | Writes immutable content-addressed artifacts to `DATA_DIR/uploads/<sha256>/`; persists metadata & results in `datasets`, `dataset_runs`, `dataset_run_results` | **Product-isolated.** Runs the pure `engine/` directly against `<sha256>/observations.parquet` without mutating competition files. |

---

## 2. Dataset & Run Lifecycle

1. **Streaming Upload (`POST /v1/datasets`):**
   - Streams `multipart/form-data` chunk-by-chunk with running SHA-256 computation.
   - Enforces `MAX_UPLOAD_MB` (default `500` MiB) **before** writing permanent files; oversized payloads abort with `413`.
   - Returns the existing dataset record cleanly (`idempotent_replay=true`) if identical bytes (`sha256`) were already uploaded and validated.
2. **Safety & Schema Validation (`ingest` + `server/config/schema_map.yaml`):**
   - Sniffs magic bytes (accepts **CSV** or **Parquet** only; rejects executables, ZIP/GZIP/RAR/7z archives, images, PDFs, NUL bytes, non-UTF8, oversize rows/columns).
   - Verifies required observation columns (`date`, `store_id`, `sku_id`, `units_sold`, `on_hand` / `on_hand_eod`, `on_promo`), Parquet Arrow column types, duplicate keys, missing `on_hand_eod` share (`<= 50%`), and quarantine gates.
   - Escapes CSV formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) in stored reports, JSON quarantine records, and API/result outputs.
3. **Immutable Content-Addressed Storage (`ready`):**
   - Stored strictly under `DATA_DIR/uploads/<sha256>/` using fixed internal filenames (`observations.parquet`, `validation_report.md`, `quarantine_report.json`, and optional `store_master.csv`, `sku_master.csv`, `promotion_calendar.csv`, `holiday_calendar.csv`, `labels.csv`), never user-supplied filenames.
   - Covered by `.gitignore` (`uploads/` and `data/parquet/*`). Never committed to git or written to `data/raw/`.
4. **Reproducible Execution (`POST /v1/datasets/{id}/runs`):**
   - Uniquely identified by `(dataset_sha256, config_hash, code_version, as_of_from, as_of_to)`.
   - Requesting an identical finished run returns it immediately without recomputing.
   - At most **one** active (`queued` / `running`) run per dataset at a time (`409` on concurrent trigger).
   - Calls pure `engine` functions per store with zero database reads inside `engine/`, supports mid-run checkpoint recovery after restarts, progress tracking (`0.0..1.0`), and cancellation (`POST /v1/runs/{id}/cancel`).
   - Marks cold-start stores/SKUs (`< cfg.min_history_days`) as `evidence_status="low_evidence"` (`score=0.0`).
   - Evaluates with `local_scorer.evaluate_predictions` **only** when a valid `labels` CSV was uploaded (`accuracy_status="measured"`); otherwise records `accuracy_status="accuracy unmeasured"` and keeps `precision_at_20=null`.

---

## 3. Reproducibility & Re-Running Old Versions

Every run persists `config_name`, `config_hash` (SHA-256 of serialized `EngineConfig`), `code_version` (deterministic SHA-256 fingerprint across `server/engine/*.py`), `as_of_from`, `as_of_to`, and deterministic `result_hash` over sorted predictions in `dataset_run_results`.

To re-run an older dataset snapshot with updated engine parameters or an earlier as-of cutoff:
1. Inspect available dataset IDs via `GET /v1/datasets` (or `GET /v1/datasets/{dataset_id}`).
2. Trigger a new run via `POST /v1/datasets/{dataset_id}/runs` specifying `config_name` (`default`, `sensitive`, `strict`) and optional `as_of_from` / `as_of_to`.
3. Poll `GET /v1/runs/{run_id}` until `status == "done"` and compare `result_hash`, `accuracy_status`, and ranked alerts (`GET /v1/runs/{run_id}/lists`).

---

## 4. Datasets UI Screen Requirements (for Prompt 22)

The admin-only `/app/datasets` frontend screen must include:
1. **Upload Panel with Streaming Progress:** Multi-file picker for `observations` (required CSV/Parquet) plus optional `store_master`, `sku_master`, `promotion_calendar`, `holiday_calendar`, and `labels` (`dev_truth`), showing byte upload progress (`MAX_UPLOAD_MB` cap) and surfacing readable validation errors.
2. **Validation & Quarantine Report Drawer:** Displays dataset SHA-256, schema map version, date span, store/SKU counts, `missing_on_hand_rate`, `duplicate_count`, and quarantined row reasons (`quarantine_report.json`).
3. **Run Trigger & Live Job Status:** Preset selector (`config_name`), optional `as_of_from` / `as_of_to` date range picker, **Run Engine** button (`409` handling when active), live progress bar (`0%..100%`), **Cancel** button, and explicit `accuracy unmeasured` badge when no labels were uploaded.
4. **Two-Version Diff / Comparison View:** Side-by-side comparison of two `dataset_run` versions (`result_hash`, `config_hash`, `code_version`, rank changes for selected `(date, store_id)` lists, and `low_evidence` item counts).

