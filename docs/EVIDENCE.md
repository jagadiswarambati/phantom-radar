# Phantom Radar — Empirical Evidence Log

Every metric reported in this repository is traced directly to a reproducible command and dataset fingerprint.

## Backtest Run — 2026-12-17T23:53:07Z (`bd9fe52`)

- **Dataset:** `R1 official synthetic pack, dev labels` (`sha256:23f05dbbad1a`, truth `sha256:8ee202a3faa6`)
- **Command:** `uv run python -m cli.backtest --split both`
- **Reports:** `backtest_bd9fe52_23f05dbbad1a.md`, `backtest_bd9fe52_23f05dbbad1a.json`
- **Current Engine Dev `precision@20` [95% cluster CI]:** `0.4327 [0.3905, 0.4738]` (row recall `0.4421`, episode recall `0.2305`, delisted `0.0038`)
- **Official Baseline (`N=7`) `precision@20` [95% CI]:** `0.3965 [0.3527, 0.4399]` (delisted `0.0520`)
- **Holdout (`2026-08-13..2026-09-02`, read #1):** `0.4690 [0.3934, 0.5432]` (delisted `0.0000`)
- **Store-Grouped 5-Fold Pooled OOS `precision@20`:** `0.4344 [0.3923, 0.4753]`
