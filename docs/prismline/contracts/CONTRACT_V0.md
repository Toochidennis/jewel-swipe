# Prismline Engine/UI Contract — v3.0.0

**Package:** `@prismline/game-contracts` (`packages/game-contracts/src`) · **`CONTRACTS_VERSION`:** `3.0.0` (CR-004 special blocks, ADR-0019/ADR-0020; the full special-block contract is CR-004 §§3–8) · **Status:** **FROZEN** — `core-contract v1` (07 Gate 3; ADR-0017). Reviewed by Codex Sol (PASS at `8d27955`); owner approved Gate 3 at `698a14b` (2026-11-24). Any change now needs a change request (`docs/prismline/changes/`) and owner approval, and is logged in `CHANGELOG.md`. It evolved through Gates 1–3 as 0.x (ADR-0004, ADR-0008). The file name `CONTRACT_V0.md` is historical.

**Scope:** this contract fixes *representation*: ids, shapes, ordering, serialization and validation. It does **not** define gameplay. Gameplay is `02_CANONICAL_RULES_V2.md` (and `03` for scoring/generation). Every choice below is labelled:
- **[REP]** representation only; no effect on game behavior.
- **[OWNER]** not a canonical rule, but it shapes content or behavior visible to players; it needs the owner's decision before the gate named.
- **[OPEN]** deliberately not decided yet; the gate named decides it.
- **canonical** restates a rule of the spec; not a contract choice.

Executable form: `src/types.ts` (types), `src/validate.ts` (runtime validators), `src/canonical-json.ts`, `src/checksum.ts`, `src/constants.ts`, and fixtures in `fixtures/`. **Tests:** `packages/game-contracts/tests/**` (contracts at 100% coverage) and `tests/integration/contract-fixtures.test.ts`.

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
Fields: the 02 R10 list plus `nextBarId` and `nextPreviewId` (id counters; required for deterministic ids), and (3.0.0) `unlockBaseRows` (0..27, the run's kept unlock progress, ADR-0020) and `guardianCharges` (0 | 1). A bar may carry `special` (a `SpecialKind`) and, for a Bounty only, `bountyAge` (0..8). `historyChecksum?` (04 E) is **not** part of the state; `stateChecksum` (§7) is computed from it instead.

| Rule | Definition | Label |
|---|---|---|
| Phases | `'READY' \| 'GAME_OVER'`. There is no in-between phase, because the engine transaction is atomic (04 G). | [REP] |
| Deadlock | **Derived, not stored**: a READY board with zero legal slides. Signalled by `DeadlockDetected`/`DeadlockCleared` events. See ADR-0009. | [REP] (design question pending in ADR-0009) |
| `nextRow` | The locked preview in READY; `null` in GAME_OVER (02 R09 step 9). | [REP] |
| `gameOverReason` | `null` in READY; `'TOP_ROW_OCCUPIED'` in GAME_OVER. | [REP] |
| `bars` | Sorted by ascending id. Occupancy is derived and never stored (02 R01). | [REP] |
| `turnNumber` | Accepted turns so far. 0 after NewRun; +1 per accepted move or Advance. | [REP] |
| `level` | Always `1 + floor(rowsClearedTotal/10)` (02 R07). The validator checks consistency. | canonical |
| `score`, `rowsClearedTotal`, `level` | Maintained by every accepted turn (02 R07, 03 A/B). **F-03 (CR-003):** `score` is 0 with no cleared rows, otherwise a multiple of 8 and at least 8 per cleared row. | canonical |
| Transitions | NewRun → READY. READY → READY (accepted turn, survives). READY → GAME_OVER (accepted turn ends with y=0 occupied). GAME_OVER is terminal (02 R11); a rejected command leaves the state unchanged. | canonical |

**State validation** (`validateGameState`): exact fields; types and ranges; bars on board; ids strictly ascending and below `nextBarId`; no overlap. A resolved state has no full row and no unsupported bar (02 R11). Top row empty in READY / occupied in GAME_OVER (02 R08). Preview grammar (§3). `level` and score consistency (F-03). Only plain objects (F-05). Special-block invariants S-1..S-7 (CR-004 §3.1): at most one special segment in `nextRow`, at most 3 specials on board + preview, at most one Guardian and none while a charge is banked.

## 3. Incoming row (`RowDefinition`)
`{previewId, bars: [{x, length, styleId, special?}]}`, segments sorted by x and non-overlapping. Grammar (02 R06, 03 C): **1–3 empty cells** and **at least one bar of length 1 or 2**. Implies never full and never empty. `validateRowDefinition` enforces it; a property test checks it against an independent tiling generator.

## 4. Commands
| Command | Fields | Notes |
|---|---|---|
| `NewRun` | `runId, seed, rulesVersion, balanceVersion, unlockBaseRows` | `seed`: unsigned 32-bit integer [REP]. `unlockBaseRows`: integer 0..27, the player's kept unlock progress (ADR-0020). Current versions: `RULES_VERSION = '2.2'`, `BALANCE_VERSION = '2.2'` (pack v2.0 + CR-003 + CR-004) [REP] |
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
- **Gate 2:** `submitMove`, `advanceRow`: the complete committed turn (02 R09).
- **Gate 3:** `newRun` (fixed starting board, ADR-0015; first preview from the source), `restoreRun` (validating; order and GAME_OVER policy in ADR-0017), `getStateSnapshot` (detached copy, canonical key order). `createEngine(source?)` returns the complete `GameEngineApi`, bound to the seeded generator (ADR-0014) by default or to a fixture `PreviewSource` (tests, golden replays, tutorial).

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
| `RowsCleared` | `waveIndex, rowIndices↑, removedBarIds↑, pointsAwarded` (CR-003: growth of 8 × rows × waves in the turn), `specials` (3.0.0: the cleared special bars `{blockId, kind}`, ascending, ⊆ removedBarIds) | One per wave. `waveIndex` counts 1, 2, … across the whole turn (02 R07). Each wave follows a `BarsFell` since the action, insertion or previous wave (F-01) |
| `ScoreChanged` | `from, to, delta` | **Mandatory** (1.0.0): immediately after each `RowsCleared`, `delta = pointsAwarded`, chained `from = previous to` |
| `BoardShiftedUp` | `barIds↑, fromRows, toRows` (= fromRows − 1) | Exactly once per accepted turn, **even with no old bars** (empty arrays) |
| `RowInserted` | `previewId, bars` (all on y=9, ids and x ascending) | Immediately after `BoardShiftedUp` |
| `LevelChanged` | `fromLevel, toLevel` (may skip levels) | At most once per turn, after the last wave |
| `GameEnded` | `reason` | Last event of a losing turn; then there is no preview (02 R09 step 9) |
| `PreviewLocked` | `previewId, rowDefinition` | After a surviving turn; also NewRun's first event (turn 0). `previewId = RowInserted.previewId + 1` (F-04) |
| `DeadlockDetected` / `DeadlockCleared` | `{}` | After `PreviewLocked`, when the new board has zero legal slides / when an Advance turn leaves a board with legal slides |

**Special-block events (3.0.0):** `SpecialActivated`, `SpecialTargeted`, `BarsRemovedByEffect`, `BarsPulled`, `BonusAwarded` (then its `ScoreChanged`), `GuardianCharged`, `SpecialFizzled`, `BountiesAged`, `GuardianSpent`. Payloads: CR-004 §8.1. They form the Effect Phase after a wave (depth ≤ 2) and the turn tail; grammar and checks V-1..V-10: CR-004 §8.3.

**Validators are total:** any input yields a result; unreadable values are reported, never thrown.

**Turn transcript grammar** (`validateTranscript`, 02 R09; reads 04 F through errata E-001):
`TurnStarted, (MoveCommitted|RowAdvanced), [falls/waves]*, BoardShiftedUp, RowInserted, [falls/waves]*, [BountiesAged], [LevelChanged], (GameEnded | [GuardianSpent SpecialFizzled(GUARDIAN)*] PreviewLocked [DeadlockDetected|DeadlockCleared])`, where each wave may be followed by its Effect Phase (CR-004 §8.3). An Advance turn has no pre-insertion falls or waves (02 R08). `DeadlockCleared` occurs only on Advance turns, and a surviving Advance turn always ends with `DeadlockDetected` or `DeadlockCleared`. `RowInserted` geometry must satisfy the §3 grammar.

The validator checks structure and numbering, not physics. Whether the falls and clears are *correct* is proven by Gate 2 golden fixtures.

**NewRun events** (turn 0, `validateRunStart`): `PreviewLocked` for preview id 1 (sequence 0), optionally followed by `DeadlockDetected`. The fixed starting board (ADR-0015) always has legal slides, so the engine emits only `PreviewLocked`. `validateTranscript` covers accepted turns.

## 6. Serialization and determinism [REP]
- **Canonical JSON** (`canonicalJson`): plain objects and dense arrays only, object keys sorted by UTF-16 code unit, no whitespace, safe integers only. Anything else (fractions, sparse arrays, Date/Map/Set/class instances, cycles, undefined, functions, bigint) throws `ContractError`. Two equal states or transcripts serialize to identical strings (02 R10 "byte-identical … after consistent serialization").
- All contract numbers are integers; no floats anywhere in state or events.
- **The state is the save snapshot.** `RestoreResult` returns either `ok` or `incompatible` with reason `UNSUPPORTED_SCHEMA | UNSUPPORTED_VERSION | INVALID_SNAPSHOT` (02 R10 "fail with a recoverable message").

## 7. PRNG, replay and versions
| Item | Definition | Label |
|---|---|---|
| Gameplay PRNG state | `{algorithm: 'sfc32', words: [4 × uint32]}` | **APPROVED (ADR-0008)**. Seeding: four splitmix32 outputs of the uint32 seed, then 12 outputs discarded. Draws: `uniformInt` (rejection sampling, no modulo bias), `weightedChoice` (integer weights). Test vectors from an independent Python implementation: `packages/game-engine/tests/prng.test.ts`. Only the generator's candidate sampling consumes it (03 D.6). |
| `styleId` source | Deterministic: `(previewId + index) mod 5` for generated rows, `id mod 5` for the starting board. No cosmetic PRNG. | **[OWNER] decided, ADR-0016** |
| Replay record | **`ReplayData`** (fixture kind `replay`): `{previewSource: 'fixture'\|'seeded', initialState \| null, previews, steps: [{command, status, events, stateChecksum}], finalState}`. `initialState` is null exactly when step 0 is an accepted NewRun; NewRun only as step 0; seeded replays have no `previews`. `npm run test:replay` replays each one straight and with a save/restore before every step. | [REP] |
| State checksum (07 Gate 3) | `stateChecksum(state)`: FNV-1a 32-bit over the UTF-8 bytes of `canonicalJson(state)`, 8 lowercase hex digits. Divergence detection, not security. | [REP] (ADR-0017) |
| Version support | The engine supports exactly `SCHEMA_VERSION 2`, `RULES_VERSION '2.2'`, `BALANCE_VERSION '2.2'` (schema-1 saves are `UNSUPPORTED_SCHEMA`). Anything else → `UNSUPPORTED_VERSION` / incompatible restore. | [REP] |

## 8. Fixtures
`ContractFixture = {fixtureId, contractsVersion, kind: 'state'|'command'|'transcript'|'replay', normative, specRefs, description, notes, data}`. `normative: true` means the expected values come from the spec; `false` means schema sample only. Gate 0 fixtures (`packages/game-contracts/fixtures/`, also exported as `@prismline/game-contracts/fixtures/*`):

| Fixture | Normative | Content |
|---|---|---|
| `state.r12-ready` | no (bars are from 02 R12; seed, PRNG and preview are samples) | R12 starting board |
| `command.r12-slide-b` | **yes** (relative to `state.r12-ready`'s id assignment) | R12 move: B 2→4 |
| `transcript.r12-sample` | no | R12 turn: B moves, D falls, row 9 clears for 8 (CR-003; the spec R12 example says 100 under the superseded R07); then a sample insertion and preview |
| `state.game-over-sample`, `command.new-run-sample`, `command.advance-row-sample` | no | schema samples |

Golden replays (`replay.*.json`): the five Gate 2 scenarios are **normative** (fixture previews, physics from the spec; regenerated for 1.0.0 with physics proven unchanged). `replay.seeded-s1-start` and `replay.seeded-s3-game-over` are seeded engine baselines (not normative: generator output, not spec values).

## 9. Not decided by this contract (and where it is decided)
- Deadlock design question: owner, ADR-0009 (frequency measured in the Gate 3 simulation).
- Whether the UI offers to resume a finished (GAME_OVER) save: Gate 4 (C-19).
- Tutorial content: Gate 5 (C-15).
- `styleId` palette size and colours: Gate 5 / a later balance version.
- Balance tuning (weights, caps, percentile): 03 I, by a new balance version only.
