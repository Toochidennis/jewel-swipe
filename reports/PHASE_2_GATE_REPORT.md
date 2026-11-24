# PHASE 2 GATE REPORT — Gravity, cascades, rising rows and top loss

```
Phase: Gate 2 — Gravity, cascades, rising rows and top loss (spec 07 §Gate 2; ADR-0010, ADR-0013)
Agent: Claude Opus 5.5 (orchestrator, engine owner, implementation); Codex GPT-6.1 Sol medium (independent review)
Date / timezone: 2026-11-24 (UTC), 08:36:27 → ~09:05 (28.2 min elapsed to final gates, measured)
Commit SHA: final candidate a25d8bc (branch claude/gate2-turn, fast-forwarded to main with this report)
Rules version / balance version / API contract version: rules 2.0 / balance 2.0 / @prismline/game-contracts 0.3.0 (provisional)
System: Windows 11 Pro 10.0.26200, Git Bash; Node v26.3.0; npm 11.16.0; no browser used
Authorizing user instruction: "PRISMLINE — AUTHORIZE GATE 2: COMPLETE TURN RESOLUTION" (owner message, 2026-11-24)
```

**Verdict (agent recommendation): READY FOR REVIEW.** Every Gate 2 criterion passed; Gate 1 behavior is preserved; there are no blockers. **Gate 3 is not started.**

## 1. Implemented (`packages/game-engine/src`)
| File | Content |
|---|---|
| `physics.ts` | `fall`: synchronous one-cell gravity ticks on a tick-start snapshot (02 R04). A bar drops only if every cell directly below is empty, so partial support holds the whole bar. Bars are never split (x, length and id never change). One `BarsFell` per tick, moves in id order. Termination bound `LAST_Y × bars`, with an assertion (`GravityLimitError`). `fullRows`, `settle`: gravity to rest, then all full rows clear as one wave, repeated to a fixed point (02 R05; never checked mid-tick) |
| `turn.ts` | `submitMove` / `advanceRow` (02 R09): validate (Gate 1) → `TurnStarted` → slide via `slideBar` (`MoveCommitted`) and settle, or `RowAdvanced` (no slide, no pre-insertion stage) → `BoardShiftedUp` → insert exactly the locked preview at y=9 with new ids ascending by x (`RowInserted`) → settle (gravity **before** clears, 02 R06) → loss check (`GameEnded` if y=0 is occupied, 02 R08) → else lock the next preview (`PreviewLocked`) and report `DeadlockDetected` / `DeadlockCleared`. A rejected command returns the **identical** state with no events. A precondition violation throws `EngineStateError` (no locked preview; a bar on y=0 before the shift) |
| `preview.ts` | `PreviewSource` interface (request: previewId, turn, resolved board, PRNG state → response: row, PRNG state). `fixturePreviewSource`: fixture-only, keyed by preview id; exhaustion throws `PreviewSourceError` |
| `transcript.ts` | Event collection with `(turn, sequence)` ids and tick/wave counters across the whole turn |
| `index.ts` | `createEngine(source)`: the contract API shape bound to a preview source. Also exports `submitMove`, `advanceRow`, the errors and the preview types |

**Not implemented (by scope):** scoring formula, level and `rowsClearedTotal` (left unchanged, ADR-0013), the seeded generator, `newRun`, persistence and restore, UI, animation.

## 2. C-10 decisions recorded (ADR-0013; CONTRACT_V0 §2/§4/§5/§7; CHANGELOG 0.3.0)
- **Preview source.**
  - Previews come from an explicit, deterministic fixture sequence behind `PreviewSource`. No random generator, `Math.random`, `Date` or timers.
  - The turn consumes the already-locked `nextRow`. The source is called only **after** the turn is resolved and the run survived, so it can't influence physics.
  - The returned row is checked against the grammar and the PRNG state is checked (density included).
  - Exhaustion fails explicitly. A test confirms the error and that no state is returned.
  - Gate 3's seeded generator plugs into the same interface.
- **Scoring.**
  - Gate 2 transcripts are factual: `RowsCleared {waveIndex, rowIndices, removedBarIds}`, with no `pointsAwarded`, `ScoreChanged` or `LevelChanged`.
  - The dependency on a `ScoreChanged` after every wave is resolved in contract **0.3.0**: scoring is optional and **all-or-nothing per turn**. No placeholder events.
  - Gate 3 adds the R07 formula and level.
- **F-01, F-02, F-04** are implemented in the transcript validator (each wave needs a preceding fall; removed bars never reappear and inserted ids are new; new preview id = inserted id + 1).

## 3. Acceptance criteria
| Criterion (spec 11 / 07) | Status | Evidence (hand-derived expectations, not recorded output) |
|---|---|---|
| PHY-01 partial support holds | **PASSED** | `physics.test.ts`: a 3-bar on one supporting cell doesn't move |
| PHY-02 falls to the first support or the floor | **PASSED** | 4 ticks to rest on a support; to the floor when nothing is below |
| PHY-03 independent bars fall in one synchronous tick | **PASSED** | Both move each tick, listed by id |
| PHY-04 tick-start snapshot | **PASSED** | Upper bar of a stack waits one tick: ticks `[1]`, `[1,2]`, `[2]` |
| CLR-01 CR-001 conservation, no slide-only clear | **PASSED** | Gate 1 conservation property. F-01 rejects any transcript clearing without a fall. Turn properties show every accepted transcript is valid |
| CLR-02 R12 drop-fill (wave 1) | **PASSED** | `turn.test.ts` full transcript, plus `replay.r12-clr02` |
| CLR-03 two full rows → one wave | **PASSED** | `rowIndices [8, 9]` in one wave |
| CLR-04 a later wave in the same turn | **PASSED** | Internal cascade: row 8 clears, a bar falls 2 rows, row 9 clears (wave 2). Turn level: wave 1 before insertion, wave 2 after (`replay.cascade-clr04-ins02`) |
| INS-01 exactly one row, matching the preview | **PASSED** | Every golden replay; property: exactly one `RowInserted` per accepted turn |
| INS-02 gravity first after insertion, then clear | **PASSED** | Bar E drops into the incoming gap (tick 3), then wave 2 |
| INS-03 temporary top contact survives | **PASSED** | Shifted column reaches y=0, unzips over 9 ticks, wave 1, 8 more ticks; READY (`replay.top-contact-ins03`) |
| INS-04 top row still occupied → GAME_OVER | **PASSED** | `GameEnded(TOP_ROW_OCCUPIED)`, board kept, no preview requested; a further move → `GAME_OVER` rejection |
| INS-05 Advance Row on deadlock | **PASSED** | Empty board → insert, `DeadlockCleared`; rejected `NOT_DEADLOCKED` while a slide exists |
| **GM-03 one committed turn (completes ADR-0010)** | **PASSED (now complete)** | `turnNumber + 1` and exactly one rising row per accepted action (properties and goldens), on top of Gate 1's legality and X update |
| No unbounded gravity or cascade | **PASSED** | Proven bound plus `GravityLimitError` test; every wave removes ≥ 8 cells |
| State validity, immutability, determinism | **PASSED** | Properties over generated boards, moves and previews: result passes `validateGameState`; transcript passes `validateTranscript`; cells conserved (after = before + inserted − 8·cleared rows); ids stable, never reused; GAME_OVER ⇔ final y=0 occupied; frozen input unchanged; repeated runs byte-identical; 5-turn replays identical |
| Deterministic fixture replay | **PASSED** | `npm run test:replay`: 5 normative golden replays (7 commands) reproduced byte for byte |
| Gate 1 behavior preserved | **PASSED** | All Gate 1 tests pass unchanged (the arbitrary was only moved to helpers) |

## 4. Tests run (by change impact, ADR-0012)
**During development:** focused `packages/game-contracts` (238 tests, 100%), `packages/game-engine` (72 → 80 tests, 100%) and `tests/integration` runs, plus focused lint and `tsc`.

**Final acceptance, run once on `a25d8bc`** (raw logs in `reports/logs/PHASE_2/`):

| Check | Result | Time |
|---|---|---|
| `npm run lint` | exit 0 | 8.1 s |
| `npm run format:check` | exit 0 | 10.5 s |
| `npm run typecheck` | exit 0 | 18.0 s |
| `npm run test:coverage` | exit 0; **17 files, 398 tests passed**; Statements 100% (733/733), Branches 100% (396/396), Functions 100% (155/155), Lines 100% (612/612) | 16.8 s |
| `npm run test:replay` (new) | exit 0; 6 passed | 6.2 s |
| `npm run build` | exit 0 | 11.2 s |

**Not run:**
- `test:codex-route` (no orchestration change)
- `npm ci` (dependencies unchanged)
- `simulate:seeds` (Gate 3) and `test:e2e` (before Gate 4)
- remote CI (ADR-0011)

Coverage is a floor, not the proof. Behavior is established by the hand-derived goldens, the property tests and Codex's independent reference resolver (§5).

**Problems found and fixed during development:**
- Two test expectations of my own were wrong on hand re-derivation, and corrected before implementation: a cascade scenario, and a top-row precondition test.
- Three unreachable or untested branches were removed or tested.
- **A real environment defect:** `core.autocrlf=true` gave CRLF working copies after Gate 1's merge, which made `format:check` fail. Fixed with `.gitattributes` `* text=auto eol=lf`. The spec's byte-exact `-text` rule is kept; there was no content change.
- This time the commit was chained behind its checks; it was blocked once and fixed before committing.

## 5. Independent review (Codex GPT-6.1 Sol, medium, read-only, via `scripts/codex-route.sh`)
- **Scope:** thorough initial review of `24baf66..20fa9be` from an empty-diff anchor worktree (the diff is 3,311 lines, over the Windows command-line limit), timeout 900 s. Brief: 02 R03–R11, 11 PHY/CLR/INS, 07 Gate 2, ADR-0010/0013, errata, purity.
- **Verdict: PASS, no blockers.**
  - Codex reproduced all five golden replays.
  - An **independent reference resolver** it wrote matched physics events and final boards for **11,275 accepted actions across 2,000 generated runs**, including 3,532 clear waves and 1,001 game overs.
- **Finding G2-01 (minor):** a sparse PRNG `words` array from a custom preview source passed the check (`Array.every` skips holes). **Fixed in `a25d8bc`**, with a regression test. No re-review round, per policy §4: the verdict was PASS and the fix is minor and regression-tested.
- **Verified** from Codex session `01a20cc0`: `gpt-6.1-sol`, `reasoning_effort: medium`, sandbox read-only.

## 6. Execution metrics (measured)
| Item | Value |
|---|---|
| Gate 2 elapsed (authorization to final gates) | 28.2 min |
| Codex review | adapter 251 s; Codex session 242 s; wrapper wall **622 s**; input 735,004 tokens (643,328 cached), output 5,819 (1,554 reasoning) |
| Final gate set | 70.8 s (lint 8.1, format 10.5, typecheck 18.0, coverage 16.8, replay 6.2, build 11.2) |
| Claude subagents | none (engine implemented directly by the orchestrator) |
| Costs | not available (the adapter's cost field is always 0) |

**Largest observed latency: Codex start-up.**
- The wrapper was invoked about 6.2 minutes (≈372 s) before Codex's session log begins (08:51:28Z). Gate 1 showed a smaller ~50 s gap.
- The ~13 s role lookup explains only part of it. The cause is **not yet established**; Codex desktop plugins or MCP start-up are suspected but unverified.
- Recommendation: measure Codex start-up separately before the next Codex review.

## 7. Deferred to Gate 3 (and later)
- **Gate 3:**
  - scoring: the 02 R07 wave formula, `pointsAwarded`/`ScoreChanged` made mandatory, level and `rowsClearedTotal` (ADR-0013)
  - the seeded sfc32 generator behind `PreviewSource` (ADR-0008 conditions)
  - candidate fairness (C-11, C-12), the curated start (C-14), tutorial scenarios (C-15), checksum (C-16), the 10k-seed protocol and `simulate:seeds` (C-18)
  - `newRun`/`restoreRun`/`getStateSnapshot`, save/restore policy (C-19, F-03, F-05), the NewRun transcript grammar
  - deadlock frequency (ADR-0009)
- **Before Gate 4:** Playwright. **Remote CI:** deferred (ADR-0011).
- **No blockers.**

## 8. Git
- Commits on `claude/gate2-turn`:
  - `20fa9be` feat(engine): Gate 2 committed turn
  - `a25d8bc` fix G2-01
  - plus this report
- Fast-forwarded to `main`. Review anchor worktree and branches removed. Working tree clean; nothing pushed.

```
Agent recommendation: READY FOR REVIEW — all Gate 2 criteria PASSED; GM-03 now complete
Independent reviewer: Codex GPT-6.1 Sol medium — PASS (1 minor finding fixed)
Owner gate decision: PENDING
Owner approval date/record: —
Next phase permission: NO — Gate 3 requires the owner's explicit authorization
```
