# CR-004 WU9 — simulation results and balance sign-off

**Status:** COMPLETE. All five runs passed and the owner signed off on 2026-11-30.
**Candidate:** engine `db616f7` (rules/balance 2.2, contract 3.0.0), with ADR-0021 (Drill bores up, `BEAM_RANGE` 9) and ADR-0023 (Beam/Drill nearest-bar fallback).
**Baselines:**
- Greedy-1 2.1 at `8d1ed36` (worktree `../prismline-sim21`), run immediately before the 2.2 greedy base-0 run.
- Random 2.1 from the stored CR-003 run.

**Protocol:** CR-004 §11.4 with the 2026-11-29 amendment (greedy-1 on seeds 1..1000; random on 10,000 seeds). 4 shards, owner's machine, 2026-11-30 08:32–11:16 UTC.
**Raw data:** `reports/logs/CR004/<policy>-<rules>-base<rows>/simulation.json`, timeline `reports/logs/CR004/wu9-timeline.txt`. The superseded candidates are archived in `pre-adr0021/` and `pre-adr0023/`.

## §11.4 targets

| Metric | Target | Result | Verdict |
|---|---|---|---|
| Validity failures (state, transcript, S-x, V-x, determinism, restore) | 0 | 0 in all runs | PASS |
| Run length vs 2.1 (base 0), p10/p50/p90 | +25 % / −10 % | random 10/19/44 (base 27: 10/20/44) vs 10/19/42 (+4.8 % p90). Greedy 300/300/300 vs 300/300/300 (turn cap). | PASS |
| Bonus share, median (p90) | ≤ 20 % (≤ 25 %) | greedy base 0: 17.5 % (22.3 %). Greedy base 27: 17.2 % (21.9 %). Random base 0: 6.1 % (**30.0 %**). Random base 27: 0.0 % (23.1 %). | PASS. The random base-0 p90 was **accepted by the owner** (ADR-0023 §4: short, low-score runs). |
| Activation rate per type | ≥ 50 % | greedy ≥ 99.0 %, random ≥ 57.4 % (base 27 ≥ 61.6 %) | PASS |
| Fizzle rate per removal type | ≤ 20 % | greedy base 0: Beam 3.7, Nova 19.5, Comet 2.8, Drill 2.7, Prism 3.4, Magnet 15.9 %. Greedy base 27: 3.8 / 19.7 / 2.9 / 4.0 / 3.2 / 16.3 %. Random ≤ 9.5 % (base 27 ≤ 8.7 %). | PASS (Nova is close to the limit) |
| Generator time per preview, p99 | ≤ 1.2 × 2.1 | 40.40 ms vs 40.95 ms = **0.99 ×** (base 0, run back to back with the baseline as §11.4 requires). Base 27 measured 68.76 ms. It is not a gated comparison: it ran 35 min after the baseline, with other session activity on the machine. | PASS |

The fallback fixed the fizzles: Beam went from 39.8 % to 3.7 % and Drill from 29.8 % to 2.7 % (greedy base 0, before and after ADR-0023).

## Reported metrics

| Metric | Greedy base 0 | Greedy base 27 | Random base 0 | Random base 27 |
|---|---|---|---|---|
| Rows per run p10/p50/p90 | 202/204/207 | 201/204/207 | 2/8/25 | 2/8/25 |
| Depth-2 rate | 2.5 % | 2.5 % | 2.1 % | 2.1 % |
| Resonance per run | 2.98 | 2.96 | 0.085 | 0.086 |
| Guardian charges / saves | 541 / 0 | 556 / 0 | 32 / 32 (turns after a save p50 2, p90 19) | 64 / 64 (p50 2, p90 18) |
| Unlock reach 27 (base 0) / runs to reach 27 at median rows | 100 % / 1 | — | 8.5 % / 4 | — |

`DEPTH_LIMIT` fizzles are 0–4 per 1,000 runs per type, which is negligible.

Spawned per run (greedy base 0):

| Spark | Beam | Surge | Nova | Comet | Drill | Bounty | Prism | Magnet | Guardian |
|---|---|---|---|---|---|---|---|---|---|
| 11.3 | 6.6 | 4.7 | 4.6 | 3.4 | 3.4 | 4.2 | 2.5 | 3.4 | 0.5 |

## Balance numbers for owner sign-off (CR-004 §2.2, balance '2.2')

Every row below is signed off as written:

| Name | Value |
|---|---|
| `SPECIALS_FROM_PREVIEW_ID` | 4 |
| `SPECIAL_ROW_PERMILLE` by level 1..8+ | 110, 117, 124, 131, 138, 145, 152, 160 |
| `SPECIAL_WEIGHTS` | spark 24, beam 14, surge 10, nova 10, comet 8, drill 8, bounty 10, prism 6, magnet 8, guardian 2 |
| `GUARDIAN_FROM_TURN` | 30 |
| `BEAM_RANGE` | 9 (ADR-0021) |
| `PRISM_CAP` / `PRISM_CAP_COMBO` | 4 / 6 |
| Spark bonus | 16 × min(k, 3) → 16 / 32 / 48 |
| Bounty bonus | 8 × (2 + age), age ≤ 8 → 16..80 |
| Surge bonus | +P_k per Surge, at most 2 per wave |
| Resonance bonus | 16 × min(n − 1, 4) → 16 / 32 / 48 / 64 |

These rules changes are already approved: ADR-0021 (Drill bores up) and ADR-0023 (Beam/Drill nearest-bar fallback).

**Owner sign-off:** APPROVED, 2026-11-30 (owner message: "approved"). Every balance row above, the four bonus formulas and the resonance bonus.

## Process notes

- **Future re-checks:** the owner asked on 2026-11-30 to shorten the simulations. Owner instruction (2026-11-30): do not spend much more time on simulations. Any future re-check uses 2,000 random seeds and 1,000 greedy seeds (about 1 h less), unless the owner asks for the full run.
- **Review:** the ADR-0023 engine change was reviewed by a fresh Opus adversarial reviewer (ADR-0022, Codex unavailable). Verdict PASS, 0 blockers. Two follow-ups:
  - the validator should check that `targetBarIds` = `[fallback]`;
  - the oracle should check `area.fallback`.
- **Wall time per run:** greedy 2.1 982 s; greedy 2.2 base 0 1,055 s; greedy 2.2 base 27 1,383 s; random base 0 2,776 s; random base 27 3,595 s. Total 2 h 43 min.
