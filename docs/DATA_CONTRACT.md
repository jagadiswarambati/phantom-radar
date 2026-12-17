# Phantom Radar — Data Contract

> **Status:** `PROVISIONAL` — `docs/problem_statement.md` is now present, while `data/raw/` contains no official RT-01 data files yet. Store attributes (`size`, `format`, `city tier`) and resources (`sales`, `on-hand inventory`, `promotion calendar`, `store master`) are noted from `docs/problem_statement.md`; exact filenames, column names, types, units, and nullability rules remain `UNKNOWN` until the official files are placed in `data/raw/` and `make profile` is re-run.

---

## 1. Provided Files & Usage (`data/raw/`)

| File | Present? | How Used |
|---|---|---|
| Official sales / on-hand inventory / promotion calendar / store master files (`docs/problem_statement.md`) | **No** (`UNKNOWN` exact filenames) | Place in `data/raw/` (git-ignored), profile with `make profile`, then ingest into canonical Parquet (`Prompt 4`). |
| `data/raw/evaluate.py` (`README.md` §4.3) | **No** | Run unmodified during backtest and submission scoring (`Prompt 4B`, `Prompt 9`). |
| `docs/problem_statement.md` (`PROMPT.md` M6) | **Yes** | Provides official resource list, constraints, and expected outcome summary. |

*Resolution:* Place all official RT-01 files in `data/raw/`, then run `make profile` and update this contract from `PROVISIONAL` to `VERIFIED`.

---

## 2. Canonical Tables (Provisional Specification)

Derived strictly from `README.md` (§1, §2.1, §4.1–4.2) and `ARCHITECTURE.md` (§2, §4). Exact source column names and file boundaries are `UNKNOWN`.

### 2.1 Daily Store–SKU Observations (`observations` — Parquet, `data/parquet/`)

Grain: one row per `(date, store_id, sku_id)` **only when a record exists** (~800 SKUs × ~25 stores × ~18 months implied by `README.md` §1; exact counts `UNKNOWN`).

| Canonical Column | Meaning | Type | Unit | Nullable | Source Column |
|---|---|---|---|---|---|
| `date` | Trading / calendar date of the snapshot | `DATE` | ISO date (`YYYY-MM-DD`) | No | `UNKNOWN` |
| `store_id` | Store identifier | `VARCHAR` | Identifier | No | `UNKNOWN` |
| `sku_id` | Product SKU identifier | `VARCHAR` | Identifier | No | `UNKNOWN` |
| `units_sold` | Units sold on `date` | `INTEGER` / `DOUBLE` (`UNKNOWN`) | Units | `UNKNOWN` | `UNKNOWN` |
| `on_hand` | System inventory on hand on `date` | `INTEGER` / `DOUBLE` (`UNKNOWN`) | Units | `UNKNOWN` | `UNKNOWN` |
| `on_promo` | Whether SKU was on promotion on `date` | `BOOLEAN` / `DOUBLE` (`UNKNOWN`) | Flag or lift (`UNKNOWN`) | `UNKNOWN` | `UNKNOWN` |

### 2.2 Store Metadata (`stores` — Parquet / App DB)

| Canonical Column | Meaning | Type | Unit | Nullable | Source Column |
|---|---|---|---|---|---|
| `store_id` | Store identifier | `VARCHAR` | Identifier | No | `UNKNOWN` |
| `store_size` | Store size (`docs/problem_statement.md`) | `UNKNOWN` | `UNKNOWN` | `UNKNOWN` | `UNKNOWN` |
| `store_format` | Store format (`docs/problem_statement.md`) | `VARCHAR` | Enum / label (`UNKNOWN`) | `UNKNOWN` | `UNKNOWN` |
| `city_tier` | Store city tier (`docs/problem_statement.md`) | `VARCHAR` | Tier (`UNKNOWN`) | `UNKNOWN` | `UNKNOWN` |
| Additional store attributes | Region, timezone, holiday calendar, etc. | `UNKNOWN` | `UNKNOWN` | `UNKNOWN` | `UNKNOWN` |

### 2.3 Optional SKU / Financial Attributes (`skus`, enabled only if present in raw files)

Per `README.md` (§2.2, §4.4) and `RULES.md` (§66), optional columns are never assumed and must be auto-disabled if absent:

| Canonical Column | Meaning | Availability | Unit |
|---|---|---|---|
| `category` | Product category / sibling group (for `transposition_or_misshelf` & diversity cap) | `UNKNOWN` | Label |
| `unit_price` | Selling price per unit (for business-value objective & rupee impact) | `UNKNOWN` | INR (`₹`, `UNKNOWN` currency scale) |
| `unit_margin` / `unit_cost` | Margin or cost per unit (for business-value objective) | `UNKNOWN` | INR (`₹`) |
| `location` / `shelf_id` | Physical shelf or aisle location | `UNKNOWN` | Identifier |

---

## 3. Mandatory Data & Ingest Rules

Binding per `README.md` §4.1–4.2 and `RULES.md` §30, §60, §66:

1. **No record is NOT zero (`README.md` §4.1 #6, `RULES.md` §30):**
   - A missing `(date, store_id, sku_id)` row represents *no record* (store closed, feed gap, or SKU not stocked/listed yet), never `units_sold = 0`.
   - Deleting a row must never increase a SKU's phantom suspicion score.
2. **Stock-out immunity (`README.md` §4.1 #7, `RULES.md` §30):**
   - Any day with `on_hand <= 0` is a genuine/recorded stock-out and must never count as phantom stock evidence.
3. **Negative sales (`README.md` §4.2):**
   - Negative sales values represent customer returns or POS corrections; they are treated as *non-evidence* for phantom detection and are never silently coerced to zero.
4. **Closed days & holidays (`README.md` §1, §4.2):**
   - Store closed days or missing trading days do not count as silent days of zero demand.
5. **Duplicates, future dates, and impossible values (`README.md` §4 L1):**
   - Duplicate `(date, store_id, sku_id)` keys, unknown `store_id` / `sku_id` references, future dates, and impossible stock values are quarantined into `quarantine_rows` with an explicit reason and reported in `reports/ingest_<runid>.md`, never silently fixed or dropped.
6. **Raw data immutability (`RULES.md` §60):**
   - Files in `data/raw/` are never modified or committed to Git. Canonical history lives in `data/parquet/` and is queried via DuckDB.
