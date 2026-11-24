# Prismline Preliminary Engine/UI Contract — v0.3.0

**Package:** `@prismline/game-contracts` (`packages/game-contracts/src`) · **`CONTRACTS_VERSION`:** `0.3.0` · **Status:** PROVISIONAL, approved as the Gate 1 contract (ADR-0004, ADR-0008). It evolves through Gates 1–3 by reviewed, logged changes (`CHANGELOG.md`) and is frozen as `1.0.0` at Gate 3.

**Scope:** this contract fixes *representation*: ids, shapes, ordering, serialization and validation. It does **not** define gameplay. Gameplay is `02_CANONICAL_RULES_V2.md` (and `03` for scoring/generation). Every choice below is labelled:
- **[REP]** representation only; no effect on game behavior.
- **[OWNER]** not a canonical rule, but it shapes content or behavior visible to players; it needs the owner's decision before the gate named.
- **[OPEN]** deliberately not decided yet; the gate named decides it.
- **canonical** restates a rule of the spec; not a contract choice.

Executable form: `src/types.ts` (types), `src/validate.ts` (runtime validators), `src/canonical-json.ts`, `src/constants.ts`, and fixtures in `fixtures/`. **Tests:** `packages/game-contracts/tests/**` (contracts at 100% coverage) and `tests/integration/contract-fixtures.test.ts`.

---

## 1. Identifiers
| Item | Definition | Label |
|---|---|---|
| `BarId` | Positive integer, unique within a run. Allocated in ascending order from `state.nextBarId`; never reused. "Sorted block IDs" (02 R04) means ascending numeric order. | [REP] |
| Inserted-row bar ids | Assigned at insertion (02 R06), ascending by x. The preview carries no bar ids, which satisfies both 02 R06 and 03 C. | [REP] |
| `PreviewId` | Positive integer from `state.nextPreviewId`, fixed when the preview is locked (02 R06 "Its ID … remain[s] fixed"). In READY, `nextRow.previewId = nextPreviewId − 1`. | [REP] |
| `RunId` | 1–64 chars of `[A-Za-z0-9_-]`, supplied by the browser shell (04 D). | [REP] |
| Event id | The pair `(turn, sequence)`. `turn` = accepted-turn number (0 for NewRun events); `sequence` = 0-based position in that turn's transcript (04 E "unique, ordered IDs per turn"). | [REP] |
| Field naming | Spec names are kept: commands and events use `blockId` for a `Bar`'s id (02 R09, 04 D/F). | [REP] |

## 2. State (`GameState`), phases and transitions
Fields: the 02 R10 list plus `nextBarId` and `nextPreviewId` (id counters; required for deterministic ids). `historyChecksum?` (04 E) is **not** included yet, see §7.

| Rule | Definition | Label |
|---|---|---|
| Phases | `'READY' \| 'GAME_OVER'`. There is no in-between phase, because the engine transaction is atomic (04 G). | [REP] |
| Deadlock | **Derived, not stored**: a READY board with zero legal slides. Signalled by `DeadlockDetected`/`DeadlockCleared` events. See ADR-0009. | [REP] (design question pending in ADR-0009) |
| `nextRow` | The locked preview in READY; `null` in GAME_OVER (02 R09 step 9). | [REP] |
| `gameOverReason` | `null` in READY; `'TOP_ROW_OCCUPIED'` in GAME_OVER. | [REP] |
| `bars` | Sorted by ascending id. Occupancy is derived and never stored (02 R01). | [REP] |
| `turnNumber` | Accepted turns so far. 0 after NewRun; +1 per accepted move or Advance. | [REP] |
| `level` | Always `1 + floor(rowsClearedTotal/10)` (02 R07). The validator checks consistency. | canonical |
| `score`, `rowsClearedTotal`, `level` at Gate 2 | **Not maintained until Gate 3** (ADR-0013): a Gate 2 turn leaves them unchanged. The facts needed to compute them are in each turn's `RowsCleared` events. | [REP] |
| Transitions | NewRun → READY. READY → READY (accepted turn, survives). READY → GAME_OVER (accepted turn ends with y=0 occupied). GAME_OVER is terminal (02 R11); a rejected command leaves the state unchanged. | canonical |

**State validation** (`validateGameState`): exact fields; types and ranges; bars on board; ids strictly ascending and below `nextBarId`; no overlap. A resolved state has no full row and no unsupported bar (02 R11). Top row empty in READY / occupied in GAME_OVER (02 R08). Preview grammar (§3). `level` consistency.

## 3. Incoming row (`RowDefinition`)
`{previewId, bars: [{x, length, styleId}]}`, segments sorted by x and non-overlapping. Grammar (02 R06, 03 C): **1–3 empty cells** and **at least one bar of length 1 or 2**. Implies never full and never empty. `validateRowDefinition` enforces it; a property test checks it against an independent tiling generator.

## 4. Commands
| Command | Fields | Notes |
|---|---|---|
| `NewRun` | `runId, seed, rulesVersion, balanceVersion` | `seed`: unsigned 32-bit integer [REP]. Current versions: `RULES_VERSION = '2.0'`, `BALANCE_VERSION = '2.0'` (pack v2.0) [REP] |
| `SubmitMove` | `runId, expectedTurn, blockId, targetX` | `expectedTurn` must equal `state.turnNumber` [REP] |
| `AdvanceRow` | `runId, expectedTurn` | Accepted only when the READY board has zero legal slides (02 R08) |

`validateCommand` checks **shape only**. A well-formed command can still be rejected (e.g. an out-of-range `targetX` is `OUT_OF_BOUNDS`, not malformed).

### Command validation and results [REP]
Checks run in this order; **the first failing check is reported** (`REJECTION_PRECEDENCE`):

| # | Reason | Status | Applies to |
|---|---|---|---|
| 1 | `MALFORMED_COMMAND` | `invalid` | all |
| 2 | `UNSUPPORTED_VERSION` (state's schema/rules/balance version not supported by the engine; for NewRun, the command's versions) | `version_mismatch` | all |
| 3 | `WRONG_RUN` | `invalid` | SubmitMove, AdvanceRow |
| 4 | `STALE_TURN` (`expectedTurn ≠ turnNumber`) | `invalid` | SubmitMove, AdvanceRow |
| 5 | `GAME_OVER` | `invalid` | SubmitMove, AdvanceRow |
| 6 | `UNKNOWN_BLOCK` | `invalid` | SubmitMove |
| 7 | `NO_OP` (`targetX = x`) | `no_op` | SubmitMove |
| 8 | `OUT_OF_BOUNDS` (`targetX < 0` or `> W − length`) | `invalid` | SubmitMove |
| 9 | `PATH_BLOCKED` | `invalid` | SubmitMove |
| 10 | `NOT_DEADLOCKED` | `invalid` | AdvanceRow |

**Rejected `MoveResult`:** `state` is **the identical input object**, `events = []`, `rejection = {reason, message}`, no PRNG use. This satisfies both 02 R09 step 2 ("return equivalent state … ideally the same immutable state") and 04 D (audit C-09). **Accepted:** a new resolved `state`, the turn's `events`, `rejection: null`. Spec test mapping: GM-01 → `OUT_OF_BOUNDS`; GM-02 → `PATH_BLOCKED`; GM-04 → `NO_OP`; GM-05 → `STALE_TURN` / `WRONG_RUN`. GM-03 is discussed below (it needs an owner decision).

**Edge cases:**
- `enumerateLegalMoves(state, blockId)` with an id that isn't on the board returns `[]`.
- A command that fails `validateCommand`, including a wrong `type` passed to `validateSubmitMove`, is `MALFORMED_COMMAND`.

### API by gate (`GameEngineApi`) — APPROVED (ADR-0010, Option A)
**Precondition:** every method except `restoreRun` assumes its `state` satisfies `validateGameState`. Behavior for an invalid state is unspecified. `restoreRun` is the validating entry point for untrusted snapshots [REP].

- **Gate 1:** `enumerateLegalMoves(state, blockId?)` (sorted by blockId, then targetX; empty in GAME_OVER); `validateSubmitMove`, `validateAdvanceRow` (return the `Rejection` the full call would give, or `null`). Pure and non-mutating. Plus an **internal** pure board step that applies a legal slide (the bar's X changes exactly once; no gravity, no turn).
- **Gate 2:** `submitMove`, `advanceRow`: the complete committed turn (02 R09). `createEngine(source: PreviewSource)` binds them, with the Gate 1 functions, to a preview source (ADR-0013): `fixturePreviewSource` at Gate 2, the seeded generator at Gate 3.
- **Gate 3:** `newRun`, `restoreRun`, `getStateSnapshot`.

**GM-03 (ADR-0010).** 11 GM-03 is verified in two parts and is **not** marked fully passed at Gate 1:
- **Gate 1 (partial):** a valid 3-cell slide with a free path is accepted, and its X changes exactly once in the board step.
- **Gate 2 (completes GM-03):** "one committed turn" via `submitMove`: `turnNumber + 1` and exactly one rising row (02 R09, R11).

## 5. Events
Envelope `{type, turn, sequence, payload}`. Payloads follow 04 F:

| Event | Payload | Placement [REP] |
|---|---|---|
| `TurnStarted` | `turnNumber` (= the new count = `turn`) | always first |
| `MoveCommitted` / `RowAdvanced` | `blockId, fromX, toX` / `previewId` | always second |
| `BarsFell` | `tickNumber, moves[{blockId, fromY, toY}]` | One per synchronous gravity tick (02 R04). `tickNumber` counts 1, 2, … across the **whole turn**. Each move is exactly one row; moves are sorted by blockId |
| `RowsCleared` | `waveIndex, rowIndices↑, removedBarIds↑` [, `pointsAwarded` from Gate 3] | One per wave. `waveIndex` counts 1, 2, … across the whole turn (02 R07). Each wave follows a `BarsFell` since the action, insertion or previous wave (F-01) |
| `ScoreChanged` | `from, to, delta` | **Gate 3.** Scoring is all-or-nothing per turn (ADR-0013). In a scored turn it comes immediately after each `RowsCleared`, `delta = pointsAwarded`, chained `from = previous to`. Gate 2 turns have none |
| `BoardShiftedUp` | `barIds↑, fromRows, toRows` (= fromRows − 1) | Exactly once per accepted turn, **even with no old bars** (empty arrays) |
| `RowInserted` | `previewId, bars` (all on y=9, ids and x ascending) | Immediately after `BoardShiftedUp` |
| `LevelChanged` | `fromLevel, toLevel` (may skip levels) | At most once per turn, after the last wave |
| `GameEnded` | `reason` | Last event of a losing turn; then there is no preview (02 R09 step 9) |
| `PreviewLocked` | `previewId, rowDefinition` | After a surviving turn; also NewRun's first event (turn 0). `previewId = RowInserted.previewId + 1` (F-04) |
| `DeadlockDetected` / `DeadlockCleared` | `{}` | After `PreviewLocked`, when the new board has zero legal slides / when an Advance turn leaves a board with legal slides |

**Validators are total:** any input yields a result; unreadable values are reported, never thrown.

**Turn transcript grammar** (`validateTranscript`, 02 R09; reads 04 F through errata E-001):
`TurnStarted, (MoveCommitted|RowAdvanced), [falls/waves]*, BoardShiftedUp, RowInserted, [falls/waves]*, [LevelChanged], (GameEnded | PreviewLocked [DeadlockDetected|DeadlockCleared])`. An Advance turn has no pre-insertion falls or waves (02 R08). `DeadlockCleared` occurs only on Advance turns, and a surviving Advance turn always ends with `DeadlockDetected` or `DeadlockCleared`. `RowInserted` geometry must satisfy the §3 grammar.

The validator checks structure and numbering, not physics. Whether the falls and clears are *correct* is proven by Gate 2 golden fixtures.

**NewRun transcript** (turn 0): proposed `PreviewLocked` (sequence 0) [+ `DeadlockDetected`]. Its grammar and validator are **[OPEN] Gate 3**, together with the curated start (C-14). `validateTranscript` covers accepted turns only.

## 6. Serialization and determinism [REP]
- **Canonical JSON** (`canonicalJson`): plain objects and dense arrays only, object keys sorted by UTF-16 code unit, no whitespace, safe integers only. Anything else (fractions, sparse arrays, Date/Map/Set/class instances, cycles, undefined, functions, bigint) throws `ContractError`. Two equal states or transcripts serialize to identical strings (02 R10 "byte-identical … after consistent serialization").
- All contract numbers are integers; no floats anywhere in state or events.
- **The state is the save snapshot.** `RestoreResult` returns either `ok` or `incompatible` with reason `UNSUPPORTED_SCHEMA | UNSUPPORTED_VERSION | INVALID_SNAPSHOT` (02 R10 "fail with a recoverable message").

## 7. PRNG, replay and versions
| Item | Definition | Label |
|---|---|---|
| Gameplay PRNG state | `{algorithm: 'sfc32', words: [4 × uint32]}` | **APPROVED (ADR-0008)**, subject to exact seed initialization, unsigned 32-bit arithmetic, this state serialization, fixed published test vectors and replay reproducibility. Seeding and draw functions are defined, with test vectors, at Gate 3. |
| Cosmetic randomness / `styleId` source | `styleId` is a non-negative integer (appearance only, 02 R01). Whether it is drawn from the gameplay PRNG, assigned deterministically, or drawn from a separately **persisted** cosmetic PRNG is not decided. 02 R10 requires replay to be byte-identical. | **[OPEN] Gate 3** (audit C-13) |
| Replay record | **`ReplayData`** (fixture kind `replay`): `{initialState, previews, steps: [{command, status, events}], finalState}`, compared via canonical JSON by `npm run test:replay` (Gate 2). Gate 3 adds seeded generation. | [REP] |
| State checksum (`historyChecksum`, 07 Gate 3) | Algorithm (pure TS; the engine may not use Node `crypto`) | [OPEN] Gate 3 (audit C-16) |
| Version support | The engine supports exactly `SCHEMA_VERSION 1`, `RULES_VERSION '2.0'`, `BALANCE_VERSION '2.0'`. Anything else → `UNSUPPORTED_VERSION` / incompatible restore. | [REP] |

## 8. Fixtures
`ContractFixture = {fixtureId, contractsVersion, kind: 'state'|'command'|'transcript', normative, specRefs, description, notes, data}`. `normative: true` means the expected values come from the spec; `false` means schema sample only. Gate 0 fixtures (`packages/game-contracts/fixtures/`, also exported as `@prismline/game-contracts/fixtures/*`):

| Fixture | Normative | Content |
|---|---|---|
| `state.r12-ready` | no (bars are from 02 R12; seed, PRNG and preview are samples) | R12 starting board |
| `command.r12-slide-b` | **yes** (relative to `state.r12-ready`'s id assignment) | R12 move: B 2→4 |
| `transcript.r12-sample` | no | R12 turn: B moves, D falls, row 9 clears for 100 (from the spec); then a sample insertion and preview |
| `state.game-over-sample`, `command.new-run-sample`, `command.advance-row-sample` | no | schema samples |

Gate 2/3 golden fixtures will be **normative** and will include expected outcomes.

## 9. Not decided by this contract (and where it is decided)
- Curated initial board (03 D.8): Gate 2/3, C-14.
- Generator details and recursion boundary: Gate 3, C-11/C-12.
- Tutorial scenarios: before the Gate 3 freeze, C-15.
- GAME_OVER save/restore policy: Gate 3/4, C-19.
- Deadlock design question: owner, ADR-0009.
- `styleId` palette size: Gate 3/5.
