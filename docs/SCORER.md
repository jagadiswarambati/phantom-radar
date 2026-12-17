# Phantom Radar — Scorer Contract (`evaluate.py`)

> **Status:** `PROVISIONAL` — `docs/problem_statement.md` is now present, but `data/raw/evaluate.py` is not present yet. Conceptual scoring rules are verified from `docs/problem_statement.md`; exact CSV headers, ordering, date format, and CLI flags remain `UNKNOWN`.

---

## 1. Known Scoring Specification (`docs/problem_statement.md` & `README.md`)

- **Primary metrics:** `precision@20` per store-day, plus `recall` on the hidden ground-truth labels (~3% of rows).
- **Daily budget invariant:** At most **20 SKUs per store per day**.
- **Expected ranked output fields (`docs/problem_statement.md` Expected Outcome #1 & Stretch Goal):**
  - Store identifier
  - SKU identifier
  - Confidence score / rank
  - One-line reason in plain English
  - Date (for per store-day evaluation)
  - Stretch typology label: `phantom` / `misplaced` / `delisted`
- **Organisers' scorer rule (`README.md` §4.3):** Once obtained, `data/raw/evaluate.py` is executed **unmodified** and its output is what is reported.

---

## 2. Unverified Details (`UNKNOWN` Until `evaluate.py` Arrives)

| Item | Status | How to Resolve |
|---|---|---|
| Exact CLI command & arguments for `evaluate.py` | `UNKNOWN` | Place `evaluate.py` in `data/raw/`, inspect its `argparse` / `main`, and run once on a dummy submission. |
| Exact submission file format (CSV / Parquet / JSON) | `UNKNOWN` | Inspect `data/raw/evaluate.py` (CSV is the documented default until verified). |
| Exact column names, ordering, and date format in submission | `UNKNOWN` | Inspect `data/raw/evaluate.py` (brief specifies store, SKU, confidence, one-line reason, and per store-day evaluation). |
| Score column meaning (rank vs float score vs probability) & tie-breaking | `UNKNOWN` | Inspect `data/raw/evaluate.py`. |
| Handling of store-days with `< 20` flagged items or `0` positive labels | `UNKNOWN` | Inspect `data/raw/evaluate.py`. |
| Stretch typology scoring (`phantom` / `misplaced` / `delisted`) | `UNKNOWN` | Inspect `data/raw/evaluate.py`. |
| Hidden label file format & evaluation window | `UNKNOWN` | Inspect `data/raw/evaluate.py` (never peek at or train on hidden labels, `RULES.md` §64). |

---

## 3. Dummy Submission Smoke Test

- **Status:** Not run (`data/raw/evaluate.py` does not exist yet).
- **Next step:** Once `data/raw/evaluate.py` is added, run it unmodified on a trivial dummy submission, verify exit code `0`, record the exact CLI command and expected schema here, and update status to `VERIFIED`.
