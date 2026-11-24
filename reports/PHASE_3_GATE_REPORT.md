# PHASE 3 GATE REPORT — Complete game systems

```
Phase: Gate 3 — Scoring, procedural generation, save/replay (spec 07 §Gate 3)
Agent: Claude Opus 5.5 (orchestrator, engine owner, implementation); Codex GPT-6.1 Sol medium (independent review)
Date / timezone: 2026-11-24 (UTC; owner's local time is UTC+1), 09:34:02 → ≈11:20
Commit SHA: reviewed final candidate 8d27955 (branch claude/gate3-systems); this report and records in the next commit, fast-forwarded to main
Rules / balance / contract: rules 2.0 / balance 2.0 / @prismline/game-contracts 1.0.0 (reviewed; frozen on owner approval)
System: Windows 11 Pro 10.0.26200, Git Bash; Node v26.3.0; Intel i5-6200U (2 cores / 4 threads), 16 GB; no browser used
Authorizing instruction: "AUTHORIZE GATE 3: COMPLETE GAME SYSTEMS" (owner message, 2026-11-24), plus the owner's decision-confirmation and adapter-bottleneck messages
```

**Verdict (agent recommendation): READY FOR OWNER REVIEW.** All Gate 3 criteria passed. The independent Codex review passed after 3 correction rounds. The 10,000-seed simulation finished with 0 failures. There are no engine blockers. One tooling decision is pending (T-03, §7). **Gate 4 is not started.**

## 1. Owner decisions implemented (questionnaire, as recorded)
| Question | Your selection (verbatim) | Implemented as |
|---|---|---|
| Ranking | "Neutral package (Recommended)" | ADR-0014: ≤12 evenly spaced legal moves (or Advance); rank survivable → clearing → lower danger → signature; drop zero-survival candidates; 60th percentile |
| Row build | "Gaps then bars (Recommended)" | ADR-0014: gap count 15/55/30, uniform gap cells, runs split by 35/35/20/10; ≤24 distinct candidates |
| Start board | "One fixed board (Recommended)" | ADR-0015: rows 7–9, six bars; B 2→4 teaches gravity and a clear |
| Colours | "Deterministic cycle (Recommended)" | ADR-0016: `styleId = (previewId + index) mod 5`; no cosmetic PRNG |

**Assumptions I made (documented, not owner choices):**
- GAME_OVER saves restore and then reject every command (C-19; the resume UI is Gate 4).
- Restore result order (ADR-0017).
- Tutorial scripted previews use the existing fixture `PreviewSource` (C-15; the content is Gate 5).
- The checksum is FNV-1a 32.
- Simulated inserted ids are above the maximum id; the generator's draw cap is 192.

## 2. Implemented
| Area | Content |
|---|---|
| Scoring and level (02 R07, 03 A/B) | Every wave: `pointsAwarded` and then `ScoreChanged`. Waves are counted across pre- and post-insertion. `rowsClearedTotal`, and `level = 1 + floor(rows/10)` with `LevelChanged` after the last wave |
| PRNG (`prng.ts`, ADR-0008) | sfc32 with splitmix32 seeding (12 outputs discarded) and uint32 arithmetic. Plain-data state. `uniformInt` uses rejection sampling; `weightedChoice` takes integer weights. Test vectors come from an independent Python implementation |
| Generator (`generator.ts`) | Production `seededPreviewSource` per ADR-0014/0016. It shares `playTurn` with committed turns (a non-recording transcript). Only candidate sampling touches the gameplay PRNG |
| Run lifecycle (`engine.ts`) | `START_BOARD`; `newRun` (validates the command, emits `PreviewLocked` for preview 1 on turn 0); `restoreRun` (reads the save once into a canonical copy, then checks and returns only that copy); `getStateSnapshot`; `createEngine(source?)` = full `GameEngineApi` |
| Contract 1.0.0 (ADR-0017) | Mandatory scoring; `validateRunStart`; `stateChecksum`; replay format (`previewSource`, per-step checksum, NewRun as step 0); F-03; F-05 |
| Performance | Gravity uses an incremental occupancy grid, and simulations skip event payloads. Same rules code, about 4.5× faster. The physics output was proven unchanged (§4) |
| Tools | `npm run fixtures:replays` (golden writer); `npm run simulate:seeds` (4 parallel shards plus merge) |

## 3. Acceptance criteria
| Criterion | Status | Evidence |
|---|---|---|
| SC-01..04 wave formula and examples | **PASSED** | `scoring.test.ts`: 100, 250, 200, 700, cap at ×5, 300/450 (03 A); cascade goldens: 100 then 200 |
| SC-05 level progression | **PASSED** | The 10th row raises the level to 2, with `LevelChanged` last before `PreviewLocked` |
| RNG-01 seeded, serializable PRNG | **PASSED** | 4 fixed vectors; JSON round trip continues the same stream |
| RNG-02 stable preview | **PASSED** | The locked preview is the row inserted, whichever legal move is made |
| RNG-03 save/resume = uninterrupted | **PASSED** | `run.test.ts` (3 seeds × 25 turns, a fresh engine and a JSON round trip before every turn); every golden replayed with a restore before every step; 100/100 in the simulation |
| RNG-04 a rejected command uses no PRNG | **PASSED** | Unit test plus `replay.seeded-s1-start` (stale, no-op and not-deadlocked commands) |
| RNG-05 caps, percentile, deterministic ties | **PASSED** | `generator.test.ts`: ≤24 distinct candidates, 12-move sampling indices, ranking and tie-breaks, percentile, fallback |
| Generator grammar and determinism | **PASSED** | Property tests; in the simulation, 236,567 of 236,567 locked previews were grammar-valid |
| Curated start (03 D.8) | **PASSED** | Fixed board, rows 7–9, READY, with legal moves; the B 2→4 clear is tested |
| Restore validation (02 R10) | **PASSED** | Unsupported schema or version, corrupt and unreadable saves all give recoverable results, never exceptions; regressions for G3-01/03/04 |
| State checksums (07) | **PASSED** | FNV-1a vectors (published plus an independent multi-byte value); recorded per replay step and checked |
| Golden replay suite | **PASSED** | 7 replays (5 normative Gate 2 scenarios regenerated; 2 seeded), each run straight and with a restore before every step |
| 10,000 seeds | **PASSED** | §5 |
| No failed P0 properties | **PASSED** | All property tests pass |
| Contract freeze (core-contract v1) | **REVIEWED — freezes on your approval** | Codex PASS at `8d27955`; CHANGELOG 1.0.0 |
| Generator benchmark on representative hardware | **PARTIAL (desktop only)** | Measured on this laptop only (§5). Mobile device timing is a later device-validation gate; nothing is claimed for phones |

## 4. Tests (change-impact policy)
**Final acceptance, run on `8d27955`** (logs in `reports/logs/PHASE_3/`):

| Check | Result |
|---|---|
| lint | exit 0 (7 s) |
| format:check | exit 0 (5 s) |
| typecheck | exit 0 (15 s) |
| test:coverage | exit 0; **22 files, 504 tests passed**; Statements 100% (1011/1011), Branches 100% (530/530), Functions 100% (202/202), Lines 100% (841/841) (13 s) |
| test:replay | exit 0; 15 passed (4 s) |
| build | exit 0 (5 s) |
| simulate:seeds | exit 0; 10,000 seeds, 0 failures (18.1 min) |

- **Rerun:** the six checks ran twice. The first run (all exit 0) lost its logs to a file-naming error in my logging helper.
- **Not run:**
  - `test:codex-route` (no orchestration code changed)
  - `npm ci` (dependencies unchanged)
  - `test:e2e` (before Gate 4)
- **Correction rounds:** focused tests only (`run.test.ts`, the replays, lint and tsc). Every regression test was confirmed to fail on the pre-fix code.
- **Physics unchanged:** the replay writer re-ran the five Gate 2 replays. Without the scoring fields, their events and final states equal the originals byte for byte. Codex also matched old and new gravity on 1,000 generated boards.

**Problems found during development:**
- One flaky timeout under coverage (CPU-bound generator tests). Fixed with an explicit `testTimeout: 30 s` and a documented reason.
- Two wrong test expectations of my own, corrected before implementation: a "doomed column" board, and a 450-points-for-3-rows case that is in fact reachable.
- One case of `npx esbuild` downloading esbuild into the npx cache for a benchmark. No project dependency was added.

## 5. 10,000-seed simulation
- **Protocol** (`tests/tools/simulate.task.ts`):
  - Seeds 1–10,000, each starting from NewRun.
  - Policy: a uniformly random legal move from a separate sfc32 stream (seed XOR 0x5eed1e55); Advance Row on a deadlock. Cap 300 turns (never reached).
  - Every state and transcript was validated, along with cell conservation, the row total and the level formula.
  - Every 100th seed was replayed twice (straight, and with a save/restore before every turn).
  - Run on the final candidate `8d27955`, in 4 shards (wall 1,045–1,064 s each).

| Measure | Value |
|---|---|
| Validity failures | **0** (start boards 10,000/10,000 valid; previews 236,567/236,567 grammar-valid) |
| Reproducibility / save-restore subset | 100/100 and 100/100 identical |
| Turns played | 236,567 (236,556 slides, 11 Advance Row) |
| Run length (turns to loss) | min 7, p10 10, p25 13, **median 19**, p75 29, p90 42, p99 80, max 153; mean 23.7; 0 runs ended within 5 turns, 1,018 within 10 |
| Deadlocks | 11 runs (0.11%), each cleared by Advance Row (empty board, ADR-0009) |
| Turns with a clear | 88,463 (37.4%) |
| Clear types (of clearing turns) | single 69,192 (78.2%); multi-row 4,523 (5.1%); cascade 14,748 (16.7%); up to 6 waves in one turn |
| Rows cleared / level-ups | 113,064 / 7,114; final level 1: 56.1%, 2: 27.4%, 3: 10.1%, 4+: 6.4% (max 11) |
| Final score | median bucket 500–999, p90 3,000+, p99 6,500+, max bucket 14,000+ |
| Preview gaps (realized) | 1: 10.6%, 2: 44.8%, 3: 44.7% (construction weights 15/55/30) |
| Preview bar lengths (realized) | 1: 68.0%, 2: 24.3%, 3: 6.3%, 4: 1.5% (construction weights 35/35/20/10) |
| Bars per preview | mostly 3–5 (2: 3.5%, 3: 25.5%, 4: 42.7%, 5: 24.1%, 6+: 4.2%) |
| Turn time incl. generation (this laptop, 4 shards on 2 cores) | mean 16.6 ms; 75.0% < 20 ms; 97.3% < 50 ms; 99.94% < 200 ms; max 965 ms |

**Balance observations.** These are measurements for your judgment, not defects, and no thresholds are implied:
1. **Selection skews rows towards more gaps and shorter bars.** Realized rows have more 3-gap rows (44.7% against a 30% construction weight) and far more 1-cell bars (68% against 35%). The likely cause is the 60th-percentile pick favouring survivable rows. 03 C warns that realized frequencies differ from the weights.
2. **Random play loses quickly** (median 19 turns). This measures the generator under a weak policy, not human difficulty. The 03 E/F greedy and lookahead policies and human sessions belong to final tuning (03 I) and were not run.
3. Deadlock is rare (0.11%), as ADR-0009 predicted.
4. **Generator cost grows with board fill.** Mobile profiling remains open (03 D.3, H).

Any tuning needs a new balance version (03 D.6). No weights were changed.

## 6. Independent review (Codex GPT-6.1 Sol, medium, read-only, via `scripts/codex-route.sh`)
Model, effort and sandbox were verified from each session's `turn_context`.

| Round | Scope | Verdict | Findings |
|---|---|---|---|
| 1 | Thorough: `46d9bf7..11ef0ef` | FAIL | **G3-01 major:** `restoreRun` returned an unvalidated copy. **G3-02 minor:** the simulation log directory was not created. Codex also independently confirmed the unchanged physics on the 5 goldens and 1,000 boards, and found scoring, level, generator ranking and PRNG use correct |
| 2 | Focused: `11ef0ef..cdf8ec4` | FAIL | G3-01/02 fixed. **G3-03 major:** versions were checked on the original but the copy was returned |
| 3 | Focused: `cdf8ec4..ac2af51` | FAIL | G3-03 fixed. **G3-04 major, introduced by my fix:** an uncopyable save got version errors before `INVALID_SNAPSHOT` |
| 4 | Focused: `ac2af51..8d27955` | **PASS** | No findings |

**C4 signal (one theme across 3 rounds).** I analysed it as the policy requires. There was no requirement ambiguity: ADR-0017 already said "unreadable first". My round-2 fix added a classification fallback that contradicted it. The fix removed the fallback, so no owner question was needed. Each fix has a regression test that fails on the previous code.

## 7. Codex adapter bottleneck (T-03) — verified cause; your decision needed
- **What happened:** after round 1, Codex finished at 10:25:25, but the wrapper returned at 10:40:11. The 14.8 min in between were spent by pid 22804, a `bash` subshell of the metaswarm adapter (parent: `codex.sh review`; it did not involve VS Code or Codex desktop processes). It exited normally with valid output, so nothing was terminated.
- **Cause:** `jq` is not installed, so the adapter's `_common.sh emit_json` falls back to escaping the entire raw log with bash `${var//…}` substitutions plus a heredoc.
  - Measured with the adapter's own function: 50 KB 2.0 s, 100 KB 8.9 s, 200 KB 55.7 s (≈n^2.6).
  - Round 1's raw log was 455 KB (the thorough review ran many commands). Rounds 2–4 (94–124 KB) took 21–27 s.
  - This also explains Gate 2's 622 s wall time against a 242 s session; it was not start-up delay.
  - Start-up itself was 18–75 s in all four rounds.
- **Side effect:** without `jq`, the adapter's token counts are always 0. The real counts come from the Codex session logs.
- **No safe project-local fix.**
  - The slow code is inside the plugin, which must stay unmodified.
  - A `jq` substitute on the wrapper's PATH would have to emulate 7 different `jq` programs and change every adapter code path.
  - Trimming Codex's output in the shim would alter review evidence.
- **Proposed controlled alternative (needs your approval):** install the official `jq` binary (e.g. `winget install jqlang.jq`). This is the adapter's own primary path, and it also restores token reporting. Then measure one review's post-processing.
- **Interim practice (used this gate):** read the verdict from the Codex session rollout as soon as the model finishes; the adapter result follows.

## 8. Execution metrics (measured)
| Item | Value |
|---|---|
| Gate 3 elapsed | 09:34:02 → ≈11:20 UTC (≈1 h 46 min), including the 18.1 min simulation and ≈29 min of review wall time |
| Codex rounds 1–4 | wall 1,382 / 163 / 91 / 93 s; model 421 / 111 / 53 / 50 s; tokens in 1.88 M / 391 k / 270 k / 260 k (mostly cached), out 8.2 k / 3.7 k / 1.5 k / 1.0 k |
| Final checks | lint 7 s, format 5 s, typecheck 15 s, coverage 13 s, replay 4 s, build 5 s |
| Claude subagents | none |
| Costs | not available (the adapter's cost field is 0; see T-03) |

Details: `reports/logs/PHASE_3/metrics.md`. Routing log: `.metaswarm/routing-log.jsonl` (4 entries).

## 9. Unresolved items
- **T-03** (tooling): pending your decision (§7).
- **Mobile generator benchmark:** later device-validation gate (no phone measured).
- **03 E/F multi-policy fairness and human sessions:** final tuning (03 I).
- **C-19 resume UI:** Gate 4. **C-15 tutorial content:** Gate 5.
- **T-01** (Windows prompt-size workaround): unchanged. **CI-01** (remote CI): deferred (ADR-0011).
- **No engine blockers.**

## 10. Git
- Commits on `claude/gate3-systems`:
  - `11ef0ef` Gate 3 systems
  - `cdf8ec4` G3-01/G3-02
  - `ac2af51` G3-03
  - `8d27955` G3-04
  - plus the records and report commit
- Fast-forwarded to `main`. The review anchor worktree and branch were removed. Nothing pushed.

```
Agent recommendation: READY FOR OWNER REVIEW — all Gate 3 criteria PASSED (mobile benchmark deferred)
Independent reviewer: Codex GPT-6.1 Sol medium — PASS in round 4 (3 major + 1 minor fixed)
Contract: 1.0.0 reviewed; frozen on your approval
Owner gate decision: PENDING
Next phase permission: NO — Gate 4 requires your explicit authorization
```
