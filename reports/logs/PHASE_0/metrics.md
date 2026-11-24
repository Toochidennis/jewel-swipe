# Phase 0 execution metrics (measured; no estimates)

Source of each number is given. Machine: Windows 11, Git Bash, Node v26.3.0. Timings are from bash `$EPOCHREALTIME`, on a warm cache, measured on 2026-11-24 at `e48bc29`.

## Local commands
| Command | Wall time |
|---|---|
| `npx vitest run` (268 tests) | 7.7 s |
| `npx vitest run --coverage` | 12.6 s |
| `npm run lint` | 14.0 s |
| `npm run typecheck` (root + 3 workspaces) | 19.7 s |
| `npm run build` | 6.1 s |
| `bash scripts/codex-route.test.sh` (37 tests, fake codex) | 82.7 s |
| `codex-route.sh health --role coder` | 15.9 s |
| `metaswarm-agents.sh resolve coder codex` (plugin role lookup) | 13.0 s |
| `npm ci --prefer-offline` (Gate 0, from `npm-ci.txt`) | ~2 min |

One full gate set (vitest + coverage + lint + typecheck + build + wrapper tests) ≈ 143 s.

## Codex reviews (adapter `duration_seconds`; tokens from `raw_log` `turn.completed`)
| Run | Duration | Input (cached) | Output (reasoning) |
|---|---|---|---|
| Foundation audit r1 | 139 s | 357,145 (294,656) | 4,413 (1,023) |
| Foundation audit r2 | 113 s | 273,300 (226,304) | 3,635 (949) |
| Foundation audit r3 | 98 s | 362,352 (307,968) | 2,725 (462) |
| Spec review B, attempt 1 | 3 s | — (exit 126, Windows command-line limit, T-01) | — |
| Spec review B, attempt 2 | 177 s | 375,056 (312,192) | 6,334 (1,343) |
| Gate 0 review r1 | 193 s | 979,008 (886,272) | 5,163 (1,906) |
| Gate 0 review r2 | 186 s | 799,352 (700,288) | 5,004 (946) |
| Gate 0 review r3 | 160 s | 754,307 (663,296) | 3,972 (1,275) |
| **Total** | **1,069 s** | **3,900,520** | **31,246** |

Model and effort for every run: `gpt-6.1-sol`, medium (from the Codex session logs).

## Claude reviewers (subagent completion records)
| Run | Duration | Tokens |
|---|---|---|
| Spec review A (Opus) | 394 s | 140,020 |
| Gate 0 review r1 (Opus) | 398 s | 155,945 |
| Gate 0 review r2 (Opus) | 268 s | 115,805 |
| Gate 0 review r3 (Opus) | 399 s | 160,045 |
| **Total** | **1,459 s** | **571,815** |

**Costs:** not available. The adapter's `cost` field is always 0, and Claude per-run cost isn't reported to the session.

## Three largest observed latency sources, and recommendations
1. **Full-scope review rounds.**
   - Observed: each Gate 0 round ran a Claude reviewer (268–399 s) and Codex (160–193 s) in parallel; 3 rounds ≈ 18 min of review wall time.
   - Rounds 2 and 3 were briefed as *fresh full-scope* reviews. Codex read 0.75–0.98 M input tokens per round, versus 0.27–0.36 M for the smaller foundation audits.
   - **Recommendation (adopted, policy §4):** brief correction rounds with the previous blockers and the commit range, and widen only when there is new risk.
2. **Plugin role lookup on Windows** (13.0 s per `--role` call).
   - Observed: it dominates `codex-route.sh health` (15.9 s) and much of the 82.7 s wrapper test suite.
   - The shim pins the Codex model anyway, so the lookup only feeds a JSON field that the wrapper rewrites.
   - **Recommendation (not implemented; needs approval because it changes the verified wrapper):** have `codex-route.sh` drop `--role` before calling the adapter. Measure the saving before adopting it.
3. **Repeated full gate sets and tool-failure retries.**
   - Observed: a full gate set takes ~143 s, and Gate 0 ran it after almost every edit.
   - Failure costs seen this project: the stdin hang cost a full 600 s timeout (pre-Gate 0; now fixed in the wrapper). The Windows command-line limit failed in 3 s but needed a manual rerun (T-01). Several shell-quoting failures in orchestrator scripts needed reruns.
   - **Recommendations:**
     - Adopted (policy §5): focused tests during development; full gates once at acceptance.
     - Adopted (policy §2): preflight the diff size.
     - Possible later improvement: an automatic size check in the wrapper, not implemented.
