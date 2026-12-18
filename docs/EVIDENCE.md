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

## Learned Re-Ranker Gate (Prompt 9B) — 2026-12-18T00:15:33Z

- **Dataset:** `R1 official synthetic pack, dev labels` (dev stores only, `date <= 2026-09-02`)
- **Command:** `uv run python -m cli.train`
- **Result:** ADOPTED `ranker=learned` (diff=+0.0598 >= max(0.01, half_ci=0.0563)=0.0563 and worst_format_delta=+0.0000 >= -0.01)
- **Held-Out Rules `p@20` [95% CI]:** `0.4466 [0.3949, 0.4975]`
- **Held-Out Learned `p@20` [95% CI]:** `0.5064 [0.4523, 0.5649]` (pool recall `0.9290` @ top 400)

## Rupee-Impact Estimate (Prompt 10) — 2026-12-18T00:25:49Z

- **Dataset:** `R1 official synthetic pack, dev labels` (`sha256:23f05dbbad1a`)
- **Command:** `uv run python -m cli.impact`
- **13 Dev Stores (Measured):** Gross `INR 893,109/yr`, Cost `INR 427,050/yr`, Net `INR 466,059/yr`
- **25-Store Chain (ASSUMPTION similar stores):** Gross `INR 1,717,518/yr`, Cost `INR 821,250/yr`, Net `INR 896,268/yr` (Monte-Carlo p5..p95: `INR -26,391`..`INR 1,135,694`)

## Backtest Run — 2026-12-18T05:01:22Z (`a53d9f1`)

- **Dataset:** `R1 official synthetic pack, dev labels` (`sha256:23f05dbbad1a`, truth `sha256:8ee202a3faa6`)
- **Command:** `uv run python -m cli.backtest --split both`
- **Reports:** `backtest_a53d9f1_23f05dbbad1a.md`, `backtest_a53d9f1_23f05dbbad1a.json`
- **Current Engine Dev `precision@20` [95% cluster CI]:** `0.4327 [0.3905, 0.4738]` (row recall `0.4421`, episode recall `0.2305`, delisted `0.0038`)
- **Official Baseline (`N=7`) `precision@20` [95% CI]:** `0.3965 [0.3527, 0.4399]` (delisted `0.0520`)
- **Holdout (`2026-08-13..2026-09-02`, read #1):** `0.4690 [0.3934, 0.5432]` (delisted `0.0000`)
- **Store-Grouped 5-Fold Pooled OOS `precision@20`:** `0.4344 [0.3923, 0.4753]`

## Backtest Run — 2026-12-18T05:34:19Z (`9e7d4ec`)

- **Dataset:** `R1 official synthetic pack, dev labels` (`sha256:23f05dbbad1a`, truth `sha256:8ee202a3faa6`)
- **Command:** `uv run python -m cli.backtest --split both`
- **Reports:** `backtest_9e7d4ec_23f05dbbad1a.md`, `backtest_9e7d4ec_23f05dbbad1a.json`
- **Current Engine Dev `precision@20` [95% cluster CI]:** `0.4344 [0.3925, 0.4749]` (row recall `0.4438`, episode recall `0.2322`, delisted `0.0029`)
- **Official Baseline (`N=7`) `precision@20` [95% CI]:** `0.3965 [0.3527, 0.4399]` (delisted `0.0520`)
- **Holdout (`2026-08-13..2026-09-02`, read #1):** `0.4712 [0.3947, 0.5456]` (delisted `0.0000`)
- **Store-Grouped 5-Fold Pooled OOS `precision@20`:** `0.4344 [0.3923, 0.4753]`

## Backtest Run — 2026-12-18T06:19:15Z (`5415a8d`)

- **Dataset:** `R1 official synthetic pack, dev labels` (`sha256:23f05dbbad1a`, truth `sha256:8ee202a3faa6`)
- **Command:** `uv run python -m cli.backtest --split both`
- **Reports:** `backtest_5415a8d_23f05dbbad1a.md`, `backtest_5415a8d_23f05dbbad1a.json`
- **Current Engine Dev `precision@20` [95% cluster CI]:** `0.4344 [0.3925, 0.4749]` (row recall `0.4438`, episode recall `0.2322`, delisted `0.0029`)
- **Official Baseline (`N=7`) `precision@20` [95% CI]:** `0.3965 [0.3527, 0.4399]` (delisted `0.0520`)
- **Holdout (`2026-08-13..2026-09-02`, read #1):** `0.4712 [0.3947, 0.5456]` (delisted `0.0000`)
- **Store-Grouped 5-Fold Pooled OOS `precision@20`:** `0.4344 [0.3923, 0.4753]`
