# CR-004 WU8 tooling smoke runs (2026-11-29) — not gate evidence

Purpose: prove `tests/tools/simulate.task.ts` (2.2) and the 2.1 back-port (`claude/sim21-baseline`, 0da18fa on fd08b27) run end to end. Small samples, 2 shards, on a machine shared with a Codex implement round, so **timings are contended and only indicative**. The §11.4 runs happen once on the final candidate (WU9).

| Run | Seeds | Validity failures | Run length p10/p50/p90 | Rows/run p50 | Bonus share median (p90) | Generator ms/preview p50 / p99 |
|---|---|---|---|---|---|---|
| random 2.2 base 0 | 200 | 0 | 10 / 18 / 41 | 7 | 0 (0.288) | 29.6 / 108.1 |
| random 2.2 base 27 | 200 | 0 | 9 / 19 / 44 | 7 | 0 (0.220) | 27.3 / 89.4 |
| greedy1 2.2 base 0 | 200 | 0 | 300 / 300 / 300 (199 capped) | 205 | 0.168 (0.211) | 8.4 / 86.5 |
| greedy1 2.2 base 27 | 200 | 0 | 300 / 300 / 300 (200 capped) | 205 | 0.165 (0.223) | 5.0 / 42.4 |
| greedy1 2.1 (baseline) | 50 | 0 | 300 / 300 / 300 | 211 | — | 4.6 / 19.8 |

Early signals for WU9 (to confirm on 10,000 seeds):
1. **Greedy-1 never loses in either version**, so its run length sits at the 300-turn cap and the "run length vs 2.1 baseline" target is uninformative for greedy1. The random policy carries that comparison.
2. **Fizzle rates (greedy1 base 0):** Drill 0.87 and Beam 0.40 `NO_TARGET` exceed the ≤ 20 % target; Nova 0.19, Magnet 0.14, Comet 0.03, Prism 0.03. Drill: most clears are row 9, where §5.6 makes Drill fizzle (`y = 9` → `NO_TARGET`).
3. **Generator time:** greedy1 p99 is 2–4× the 2.1 baseline in these contended runs, against the p99 ≤ 1.2× target (Risk 6). Needs the uncontended back-to-back measurement.
4. Activation rate ≥ 50 % holds in both policies; Guardian saves occur only under the random policy.
