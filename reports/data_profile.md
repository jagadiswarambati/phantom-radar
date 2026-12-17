# Phantom Radar - Data Profile Report

> **Status:** `PROVISIONAL` - `data/raw/` contains no tabular data files.

## 1. Files Found in `data/raw/`

No raw data files or `evaluate.py` found in `data/raw/` (only `.gitkeep`).

- **Problem statement file:** Missing (`docs/problem_statement.md` absent; using `README.md` and `ARCHITECTURE.md`)

## 2. Profile Summary (Unverified / `UNKNOWN` Until Official Data Arrives)

| Field | Value | Resolution |
|---|---|---|
| Files found | None (0 tabular files) | Add RT-01 files to `data/raw/` & Re-run `make profile` on real files |
| Row counts | `UNKNOWN` | Re-run `make profile` on real files |
| Column names and types | `UNKNOWN` | Re-run `make profile` on real files |
| Date range | `UNKNOWN` (~18 months in `README.md` §1) | Re-run `make profile` on real files |
| Number of stores | `UNKNOWN` (~25 in `README.md` §1) | Re-run `make profile` on real files |
| Number of SKUs | `UNKNOWN` (~800 in `README.md` §1) | Re-run `make profile` on real files |
| Grain | `UNKNOWN` (daily store-SKU in `README.md` §1) | Re-run `make profile` on real files |
| Zero-sale days (rows vs missing) | `UNKNOWN` | Re-run `make profile` on real files |
| Duplicate keys | `UNKNOWN` | Re-run `make profile` on real files |
| Negative values | `UNKNOWN` | Re-run `make profile` on real files |
| Stock distribution | `UNKNOWN` | Re-run `make profile` on real files |
| Share of rows with stock = 0 | `UNKNOWN` | Re-run `make profile` on real files |
| Promotion coverage | `UNKNOWN` | Re-run `make profile` on real files |
| Store attributes & cardinalities | `UNKNOWN` | Re-run `make profile` on real files |
| Price / cost / category / location columns | `UNKNOWN` | Re-run `make profile` on real files |
| Label-file shape | `UNKNOWN` (~3% labelled in `README.md` §1) | Re-run `make profile` on real files |

## 3. What the Problem Statement & Repo Spec Imply (Unverified)

- **Scale (`README.md` §1):** ~800 SKUs x ~25 stores x ~18 months of daily data.
- **Expected file domains (`ARCHITECTURE.md` §2, `README.md` §2.1):** sales, stock/on-hand, promotions, store metadata, plus organisers' `evaluate.py`.
- **Evaluation rule (`README.md` §1):** Precision@20 per store-day (plus recall) on ~3% hidden labels; stretch (`phantom` / `misplaced` / `delisted`).
- **Critical invariants (`README.md` §4.1-4.2):** missing rows stay *no record* (not zero), `on_hand <= 0` is stock-out (not phantom), negative sales are returns.
