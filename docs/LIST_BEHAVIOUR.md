# List Behaviour & Manager Usability Report

- **Dataset:** `R1 official synthetic pack, dev labels` (`sha256:23f05dbbad1a`)
- **Window:** Dev `2026-06-04..2026-09-02` (13 `dev_labelled` stores, 1,183 store-days)
- **Official vs Product Policy (`RULES.md` §E31 / Prompt 9 T6):**
  - `repeat_policy: official` keeps persistent unfixed shelves listed so `evaluate.py`
    (`hits / 20`, non-reactive truth labels) scores full episode persistence.
  - `repeat_policy: product` (`recheck_days=7`) rotates shelves marked
    clean by a store manager out of the daily top-20 for `recheck_days` days.

## Official vs Product Policy Comparison

| Metric | `official` (export) | `product` (`recheck=7d`) |
|---|---:|---:|
| Mean `precision@20` [95% cluster CI] | 0.4327 [0.3905, 0.4738] | 0.5507 [0.5152, 0.5860] |
| Row recall | 0.4421 | 0.5627 |
| Episode recall | 0.2305 | 0.3013 |
| Flags spent on `delisted` | 0.0038 | 0.0017 |
| Yesterday-to-today overlap share | 0.8503 | 0.5494 |
| Consecutive days listed (med / p75 / p90) | 3.0 / 7.0 / 16.0 | 1.0 / 1.0 / 1.0 |
| Distinct shelves checked / store / week | 34.80 | 69.09 |
| Share of hits repeat vs new episode | 0.9317 vs 0.0646 | 0.9282 vs 0.0663 |
| First-time flag hit rate | 0.1857 (699/3764) | 0.0868 (936/10781) |
| Repeat flag hit rate | 0.4794 (9539/19896) | 0.9417 (12094/12843) |

## Interpretation

- Under `official` mode, persistent phantom shelves stay ranked while unfixed (yielding
  `0.4794` hit rate on repeats and `3.0`
  median consecutive days listed).
- Under `product` mode (`recheck_days=7`), rotating verified-clean shelves
  cuts repeated checks of false alarms and increases unique shelf coverage per week.
