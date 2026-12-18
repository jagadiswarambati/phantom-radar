# Third-Party Dependencies & Licences

Generated from pinned lockfiles (`server/uv.lock` via Python `importlib.metadata`, `web/pnpm-lock.yaml` via `corepack pnpm licenses list --json`).

## 1. Python Direct Dependencies (`server/pyproject.toml`, `server/uv.lock`)

| Package | Version | Group | Licence | Attention |
|---|---|---|---|---|
| `alembic` | `1.20.1` | Runtime | MIT | No |
| `argon2-cffi` | `25.1.0` | Runtime | MIT | No |
| `duckdb` | `2.0.1` | Runtime | MIT License | No |
| `fastapi` | `0.168.1` | Runtime | MIT | No |
| `httpx` | `0.29.0` | Runtime | BSD-3-Clause | No |
| `lightgbm` | `4.7.0` | Runtime | MIT | No |
| `numpy` | `2.5.5` | Runtime | BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0 | No |
| `pandas` | `3.1.2` | Runtime | BSD-3-Clause | No |
| `pyarrow` | `26.0.1` | Runtime | Apache-2.0 | No |
| `pydantic` | `2.14.4` | Runtime | MIT | No |
| `pydantic-settings` | `2.16.4` | Runtime | MIT | No |
| `sqlalchemy` | `2.1.10` | Runtime | MIT | No |
| `uvicorn` | `0.58.0` | Runtime | BSD-3-Clause | No |
| `hypothesis` | `6.177.1` | Dev | MPL-2.0 | Weak copyleft (dev test dependency only; unmodified library use) |
| `import-linter` | `2.18` | Dev | BSD 2-Clause License | No |
| `mypy` | `2.5.0` | Dev | MIT | No |
| `pip-audit` | `2.10.1` | Dev | Apache Software License | No |
| `pytest` | `9.2.0` | Dev | MIT | No |
| `pyyaml` | `6.0.5` | Dev | MIT | No |
| `ruff` | `0.17.7` | Dev | MIT | No |
| `types-pyyaml` | `6.0.12.20261217` | Dev | Apache-2.0 | No |

## 2. Web Direct Dependencies (`web/package.json`, `web/pnpm-lock.yaml`)

| Package | Version | Group | Licence | Attention |
|---|---|---|---|---|
| `next` | `16.5.2` | Runtime | MIT | No |
| `react` | `19.3.1` | Runtime | MIT | No |
| `react-dom` | `19.3.1` | Runtime | MIT | No |
| `@axe-core/playwright` | `4.14.1` | Dev | MPL-2.0 | Weak copyleft (dev test dependency only; unmodified library use) |
| `@playwright/test` | `1.66.0` | Dev | Apache-2.0 | No |
| `@tailwindcss/turbopack` | `4.3.3` | Dev | MIT | No |
| `@types/node` | `20.19.43` | Dev | MIT | No |
| `@types/react` | `19.3.4` | Dev | MIT | No |
| `@types/react-dom` | `19.3.0` | Dev | MIT | No |
| `eslint` | `10.17.0` | Dev | MIT | No |
| `eslint-config-next` | `16.5.2` | Dev | MIT | No |
| `prettier` | `3.10.3` | Dev | MIT | No |
| `tailwindcss` | `4.3.3` | Dev | MIT | No |
| `typescript` | `5.9.3` | Dev | Apache-2.0 | No |
| `vitest` | `5.1.2` | Dev | MIT | No |

## 3. Transitive / Starter Assets Flagged for Review

| Component | Source / Role | Licence | Note |
|---|---|---|---|
| `create-next-app` starter scaffold | Initial `web/app/{layout,page,globals.css}` files & Tailwind setup | MIT | Standard Next.js starter template |
| `Geist` & `Geist_Mono` fonts (`next/font/google`) | Web typography loaded in `web/app/layout.tsx` | SIL Open Font License 1.1 (`OFL-1.1`) | Verify bundled/CDN font distribution rules |
| `@img/sharp-win32-x64` | Optional Next.js transitive image-optimization dependency | `Apache-2.0 AND LGPL-3.0-or-later` | Flagged for human confirmation (unmodified binary package, Windows dev host) |
| `lightningcss` / `axe-core` | Transitive web CSS / Playwright accessibility dev packages | `MPL-2.0` | Weak copyleft (dev tooling only; unmodified use) |
| `web/components/ui/Icons.tsx` | Original single-stroke inline SVG icon set drawn in-repo | Project (original) | Zero remote icon fonts or third-party icon packages |
