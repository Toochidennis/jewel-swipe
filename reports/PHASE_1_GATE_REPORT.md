# PHASE 1 GATE REPORT — Pure board and legal moves

```
Phase: Gate 1 — Pure board and legal moves (spec 07 §Gate 1; ADR-0010 Option A)
Agent: Claude Opus 5.5 (orchestrator, engine owner, implementation); Codex GPT-6.1 Sol medium (independent review)
Date / timezone: 2026-11-24 (UTC), 08:16:55 → 08:28:55 (12.0 min elapsed, measured)
Commit SHA: implementation ffbe968 (branch claude/gate1-movement, fast-forwarded to main with this report)
Rules version / balance version / API contract version: rules 2.0 / balance 2.0 / @prismline/game-contracts 0.2.1 (provisional, unchanged)
System: Windows 11 Pro 10.0.26200, Git Bash; Node v26.3.0; npm 11.16.0; no browser used
Authorizing user instruction: "PRISMLINE — AUTHORIZE GATE 1: GAME ENGINE MOVEMENT" (owner message, 2026-11-24)
```

**Verdict (agent recommendation): READY FOR REVIEW.** Every Gate 1 criterion passed, GM-03 is PARTIAL by design, and there are no blockers. **Gate 2 is not started.**

## 1. Implemented (`packages/game-engine/src`)
| File | Content |
|---|---|
| `slide.ts` | `slideRejection`: row-level legality per 02 R02, in contract order: UNKNOWN_BLOCK, NO_OP, OUT_OF_BOUNDS (`0 ≤ targetX ≤ W − length`), PATH_BLOCKED (the whole swept span `min(x,t)..max(x,t)+len−1`, other bars on the same row). `legalTargets`: the contiguous free run on each side. `applySlide`: the internal pure board step; X changes exactly once, other bars keep their objects; an illegal slide throws `SlideError` |
| `movement.ts` | Public Gate 1 API (CONTRACT_V0 §4): `enumerateLegalMoves(state, blockId?)` (sorted by blockId then targetX; `[]` in GAME_OVER or for an unknown id), `validateSubmitMove`, `validateAdvanceRow` (NOT_DEADLOCKED unless zero legal slides, 02 R08). Shared command checks in precedence order: MALFORMED_COMMAND, UNSUPPORTED_VERSION, WRONG_RUN, STALE_TURN, GAME_OVER. `gate1Api` is type-checked against `GameEngineApi` |
| `index.ts` | Exports the Gate 1 API |

**Not implemented (by scope):** gravity, clears, cascades, insertion, the committed turn, scoring, generation, UI, animation. Imports: only `@prismline/game-contracts` and the engine's own modules.

**C-17 (needed for determinism):**
- ESLint bans `Date`, `setTimeout`, `setInterval`, `setImmediate`, `queueMicrotask`, `crypto`, `Math.random`, and `Math` used other than as `Math.<member>`, in `packages/*/src`.
- The integration scanner checks the same set.
- Probes verified that violations are flagged and look-alikes (`{ Date: 1 }`, `Math.min`) are not.

**F-05:** not needed for Gate 1 (no restore path); stays OPEN for Gate 3.

## 2. Acceptance criteria
| Criterion | Status | Evidence |
|---|---|---|
| GM-01 move beyond the right edge (x=2, len 3, y=4 → 6) | **PASSED** | `movement.test.ts` "GM-01": OUT_OF_BOUNDS; canonical JSON of a frozen state unchanged (incl. PRNG); x=5 legal, x=−1 OUT_OF_BOUNDS |
| GM-02 path crossing | **PASSED** | "GM-02": PATH_BLOCKED across a blocker even with a free destination; multi-cell span overlap blocked; the gap before the blocker is legal |
| GM-03 valid 3-cell slide, one committed turn | **PARTIAL (by ADR-0010)** | Gate 1 half: the slide is accepted and `applySlide` changes only that bar's X, exactly once; the R12 command (B 2→4) is legal. **The committed-turn half (turn+1, one rising row) is Gate 2** |
| GM-04 targetX = current X | **PASSED** | "GM-04": NO_OP; state byte-identical (canonical JSON) |
| GM-05 stale turn / wrong run | **PASSED** | "GM-05": older and newer `expectedTurn` → STALE_TURN; wrong `runId` → WRONG_RUN, for SubmitMove and AdvanceRow; state unchanged |
| Rejection precedence (CONTRACT_V0 §4) | **PASSED** | "rejection precedence": pairwise precedence cases, UNSUPPORTED_VERSION (rules/balance/schema), GAME_OVER |
| Enumeration agrees with validation | **PASSED** | Property: for generated valid READY boards and targets −3..11, `validateSubmitMove === null` ⇔ the pair is enumerated; per-bar filter equals the full list. Codex probe: 154,804 bar/target pairs, 0 mismatches |
| Board invariants after a slide | **PASSED** | Property: only the moved bar changes, only its X; no overlap, in bounds; **each row's occupied-cell count conserved (02 R03 / CR-001)** |
| Rejections never mutate; determinism | **PASSED** | Property: arbitrary commands (incl. `fc.anything()`) against deep-frozen states. Repeated calls give equal results; canonical JSON unchanged |
| validateAdvanceRow | **PASSED** | NOT_DEADLOCKED whenever a slide exists (property and R12); accepted on an empty READY board (ADR-0009) |
| Generated boards are canonical | **PASSED** | Property: every generated board passes `validateGameState` |
| Engine purity (no Phaser/DOM/Node/time/random) | **PASSED** | tsconfig (`lib: ES2022`, `types: []`), ESLint, integration scanner over `packages/*/src` |
| 07 Gate 1: strict typecheck, `src/core` (= `packages/game-engine/src`) no Phaser/DOM imports, property tests on generated valid boards | **PASSED** | §3 |
| Independent review, no unresolved blockers | **PASSED** | §4 |

## 3. Tests actually run (by change impact, ADR-0012)
**During development:**
- focused `npx vitest run packages/game-engine` (38 tests) and `tests/integration` (64 → 69)
- engine-only coverage: 100% (76/76 statements, 51/51 branches)
- ESLint and `tsc` on the changed areas; ESLint probes for the purity rules

**Final acceptance, run once on the final candidate `ffbe968`** (raw logs in `reports/logs/PHASE_1/`):

| Check | Result | Time |
|---|---|---|
| `npm run lint` | exit 0 | 8.3 s |
| `npm run format:check` | exit 0 | 4.4 s |
| `npm run typecheck` | exit 0 | 19.8 s |
| `npm run test:coverage` | exit 0; **12 files, 320 tests passed**; Statements 100% (543/543), Branches 100% (310/310), Functions 100% (99/99), Lines 100% (457/457) | 7.2 s |
| `npm run build` | exit 0 | 6.1 s |

**Not run, with reasons:**
- `test:codex-route`: no orchestration code changed; the wrapper is untouched.
- `npm ci`: dependencies unchanged since the Gate 0 evidence.
- `test:replay`, `simulate:seeds`, `test:e2e`: deferred to Gates 2, 3 and 4.
- Remote CI: deferred (ADR-0011).

**A failure during development, recorded honestly:**
- Commit `527702e` was made while lint and `tsc` reported errors in a test file, because I didn't chain the commands. The test *behavior* was correct.
- Fixed in `f947322` with a typed arbitrary and no non-null assertion.
- Separately, my first C-17 ESLint rule also caught an existing contracts test that legitimately uses `new Date(0)`. I narrowed the determinism ban to `src` in `ffbe968`; the browser, Phaser and Node bans still cover all files.

## 4. Independent review (Codex GPT-6.1 Sol, medium, read-only, via `scripts/codex-route.sh`)
- **Scope:** the Gate 1 commit range `9999781..f947322`, read from an empty-diff anchor worktree (the diff is ~31 KB, over the Windows command-line limit T-01). Brief: `02` R01/R02/R08/R10, 11 GM-01..05, ADR-0010, CONTRACT_V0 §4, purity.
- **Verdict: PASS**, with no blocking movement or contract defects.
  - Codex's own read-only probes: 2,848 row cases and 154,804 bar/target pairs, **0 mismatches** against independent swept-path expectations.
  - It confirmed that GM-03 is correctly marked partial.
- **Findings and the changes made after review:**
  - **C1-01 (minor):** the scanner flagged property keys such as `{ Date: 1 }`. **Fixed**, with regression tests.
  - **C1-02 (minor):** a `Math` alias reached `random` unflagged. **Fixed** in the scanner and in ESLint (AST selector), with regression tests and a probe.
- **No re-review round.** The verdict was already PASS and the fixes are minor, with regression tests (policy §4).
- **Verified** from Codex's session log `01a20ca6`: `gpt-6.1-sol`, `reasoning_effort: medium`, sandbox read-only.

## 5. Execution metrics (measured)
| Item | Value |
|---|---|
| Gate 1 elapsed (authorization to final gates) | 12.0 min |
| Codex review | 117 s adapter / 167 s wall (wall includes the ~13 s plugin role lookup); input 363,000 tokens (310,016 cached), output 2,581 (434 reasoning) |
| Final gate set | 45.8 s (lint 8.3, format 4.4, typecheck 19.8, coverage 7.2, build 6.1) |
| Claude subagents | none (engine implemented directly by the orchestrator; Opus for critical engine logic) |
| Costs | not available (the adapter's cost field is always 0) |

## 6. Deferred / outstanding
- **GM-03 committed-turn half** → Gate 2 (ADR-0010).
- **Gate 2 open items** from the issue register:
  - C-10: preview source and score events in Gate 2 fixtures
  - F-01, F-02, F-04: transcript hardening
  - `test:replay`
- **F-05** (plain-object check in state validation) → Gate 3 with restore.
- **Remote CI** deferred (ADR-0011). **Playwright** before Gate 4 (ADR-0003).
- **No blockers.**

## 7. Git
- Commits on `claude/gate1-movement`:
  - `527702e` feat(engine): Gate 1 movement
  - `f947322` test typing fix
  - `ffbe968` review fixes and C-17 scope
  - plus this report
- Fast-forwarded to `main`. Review anchor worktree and branches removed. Working tree clean; nothing pushed (no remote).

```
Agent recommendation: READY FOR REVIEW — all Gate 1 criteria PASSED; GM-03 PARTIAL by ADR-0010
Independent reviewer: Codex GPT-6.1 Sol medium — PASS (2 minor findings fixed)
Owner gate decision: PENDING
Owner approval date/record: —
Next phase permission: NO — Gate 2 requires the owner's explicit authorization
```
