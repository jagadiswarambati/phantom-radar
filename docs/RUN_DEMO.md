# Running the Phantom Radar Prototype (`Prompt F0`)

## 1. Snapshot Demo Only (Zero Backend / Zero Auth Required)

Best for reliable stage demos — renders pre-exported dev-store lists, 60-day ECharts series, and measured evidence directly from `web/public/demo/snapshot.json` (with a clear `"Demo data: organisers synthetic pack, dev stores, dev labels"` banner).

**Windows (PowerShell):**
```powershell
cd web
corepack pnpm install --frozen-lockfile
$env:NEXT_PUBLIC_DATA_SOURCE="snapshot"
corepack pnpm dev --port 3000
```

**Linux / macOS (`bash`):**
```bash
cd web
corepack pnpm install --frozen-lockfile
NEXT_PUBLIC_DATA_SOURCE=snapshot corepack pnpm dev --port 3000
```

Open `http://127.0.0.1:3000` &rarr; click **Open the demo** &rarr; pick store/date &rarr; click any flagged row for the chart.

---

## 2. Full Mode (Live FastAPI Backend + Argon2id Auth + Scoped Store API)

### Step A: Prepare database & admin / user invite

**Windows (PowerShell):**
```powershell
copy .env.example .env
# Replace SESSION_SECRET in .env using:
# cd server; uv run python -c "import secrets; print(secrets.token_urlsafe(32))"
cd server
uv sync --locked
uv run alembic upgrade head
uv run python -m cli.create_admin
uv run uvicorn app.main:app --port 8000
```

**Linux / macOS (`bash`):**
```bash
cp .env.example .env
cd server
uv sync --locked
uv run alembic upgrade head
uv run python -m cli.create_admin
uv run uvicorn app.main:app --port 8000
```

*(To invite a store manager restricted to specific stores, log in as admin via `POST /v1/auth/invites` and sign up at `/signup`.)*

### Step B: Start Next.js in API mode (second terminal)

**Windows (PowerShell):**
```powershell
cd web
$env:NEXT_PUBLIC_DATA_SOURCE="api"
$env:BACKEND_URL="http://127.0.0.1:8000"
corepack pnpm dev --port 3000
```

**Linux / macOS (`bash`):**
```bash
cd web
NEXT_PUBLIC_DATA_SOURCE=api BACKEND_URL=http://127.0.0.1:8000 corepack pnpm dev --port 3000
```

Open `http://127.0.0.1:3000/login`.

---

## 3. Regenerating Offline Snapshots

- **Official pack snapshot (git-ignored at `web/public/demo/snapshot.json`, `< 5 MB`):**
  ```powershell
  cd server
  uv run python -m cli.export_snapshot --stores 3 --days 14 --out ../web/public/demo/snapshot.json
  ```
- **CI test fixture (committed at `web/tests/fixtures/snapshot.sample.json`):**
  ```powershell
  cd server
  uv run python -m cli.submit --sample
  uv run python -m cli.export_snapshot --sample --stores 3 --days 5 --out ../web/tests/fixtures/snapshot.sample.json
  ```
