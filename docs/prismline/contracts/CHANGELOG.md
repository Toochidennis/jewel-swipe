# @prismline/game-contracts — Contract Changelog

Every contract change is recorded here (ADR-0004). **BREAKING** marks changes that require consumers to change. The contract was preliminary (`0.x`) through Gate 2; `1.0.0` is frozen at Gate 3 once the gate is approved, after which changes need owner approval.

## 3.0.0 — CR-004 special blocks, WU1 (2026-11-25, ADR-0019, ADR-0020) — owner-approved rule change
- **BREAKING:** `GameState.schemaVersion` is 2 and adds the required `unlockBaseRows` (0..27) and `guardianCharges` (0 | 1). Schema-1 saves are `UNSUPPORTED_SCHEMA`.
- **BREAKING:** `NewRun` requires `unlockBaseRows` (0..27). `RULES_VERSION` and `BALANCE_VERSION` are '2.2'.
- **BREAKING:** `RowsCleared.specials` is required (`[]` when no special cleared).
- New: optional `Bar.special` / `Bar.bountyAge`, `RowSegment.special`; `SpecialKind` and the constants of CR-004 §3; invariants S-1..S-7 in `validateGameState`.
- New events: `SpecialActivated`, `SpecialTargeted`, `BarsRemovedByEffect`, `BarsPulled`, `BonusAwarded`, `GuardianCharged`, `SpecialFizzled`, `BountiesAged`, `GuardianSpent`; Effect Phase grammar and V-1..V-10 in `validateTranscript` (CR-004 §8).
- Engine (WU1 only): specials are carried through insertion and reported when cleared; `PreviewRequest` gains `level`, `unlockRows`, `guardianCharges`; previews are checked against S-3..S-5. Effects are not resolved until WU2.
- All fixtures moved to 3.0.0; golden replays regenerated (physics proven unchanged by `npm run fixtures:replays`).
- WU9 tuning (owner decision 2026-11-29, before release; still 3.0.0): a Beam's `area.rows` may span rows 0..8 (`BEAM_RANGE` 9; previously at most 4 rows). A Drill column with nothing below now hits its nearest bar above, so a `drill` hit's `row` may be above the Drill. CR-004 goldens regenerated.
- WU9 second tuning (ADR-0023, owner decision 2026-11-30; still 3.0.0): **BREAKING for area consumers:** `beam` and `drill` areas require `fallback` (a bar id or null). When a Beam's band or every Drill column is empty, the target is the one nearest bar (CR-004 §5.11) and `fallback` is its id; a Drill `fallback` must be null when any column hits. Goldens `cr004-beam-fallback` and `cr004-drill-fallback` added; the other goldens only gain `fallback: null`.

## 2.0.0 — CR-003 scoring (2026-11-25, ADR-0018) — owner-approved rule change
- **BREAKING:** `RowsCleared.pointsAwarded` follows CR-003: the turn total is 8 × rows cleared × clear waves; each wave reports the growth of that total (1 row → 8; 1 + 1 rows over two waves → 8, then 24). Shapes and event order are unchanged.
- **BREAKING:** F-03 is now: score 0 iff no cleared rows, else a multiple of 8 and ≥ 8 × rowsClearedTotal.
- **BREAKING:** `RULES_VERSION` and `BALANCE_VERSION` are '2.1'; saves and commands with '2.0' are `UNSUPPORTED_VERSION`.
- All fixtures moved to 2.0.0; golden replays regenerated (physics proven unchanged by `npm run fixtures:replays`).

## 1.0.0 — Gate 3 (2026-11-24, ADR-0017) — **FROZEN** (owner approved Gate 3 at `698a14b`)
- **BREAKING:** scoring is mandatory. `RowsCleared.pointsAwarded` is required and every wave is directly followed by its `ScoreChanged` (02 R07). Factual (unscored) transcripts from 0.3.0 are no longer valid.
- **BREAKING:** `ReplayData` adds `previewSource` (`'fixture' | 'seeded'`) and per-step `stateChecksum`; `initialState` may be `null` when the first step is an accepted NewRun (NewRun only as step 0; seeded replays have no previews). The Gate 2 golden replays were regenerated; their physics is unchanged (checked by `npm run fixtures:replays`).
- **BREAKING (validation):** F-03 score consistency in `validateGameState`; F-05 validators accept only plain objects.
- New: `validateRunStart` (NewRun events), `stateChecksum` and `fnv1a32`.
- All fixtures moved to `contractsVersion: "1.0.0"`.
- `restoreRun` (engine, ADR-0017): reads the save once into a canonical JSON copy and checks and returns only that copy (Codex G3-01, G3-03, G3-04).

## 0.3.0 — Gate 2 (2026-11-24, ADR-0013)
- `RowsCleared.pointsAwarded` is **optional**. Scoring events are all-or-nothing per turn: if a turn reports scores, every wave has `pointsAwarded` (02 R07) followed by its `ScoreChanged`. Gate 2 transcripts are factual and report none. Existing scored transcripts stay valid.
- New transcript checks:
  - **F-01:** every `RowsCleared` follows a `BarsFell` since the action, the insertion or the previous wave (02 R03, R05).
  - **F-02:** removed bars are never referenced again, and inserted ids are new.
  - **F-04 (BREAKING for hand-made transcripts):** `PreviewLocked.previewId` must equal `RowInserted.previewId + 1`.
- New fixture kind **`replay`** (`ReplayData`: initialState, previews, steps of {command, status, events}, finalState). Gate 2 golden replays `replay.*.json`, run by `npm run test:replay`.

## 0.2.1 — Gate 0 review round 2 (2026-11-23)
- Density check now tests every index as an own property (a hole padded by an extra property was accepted) (Codex Y-01, Claude S-01).
- Validators and `canonicalJson` are total: throwing getters, revoked proxies and extreme nesting yield issues or `ContractError`, never other exceptions (Y-02, S-02).
- The transcript fixture wrapper requires an own `events` field (Y-03).
- `RowInserted` geometry must satisfy the incoming-row grammar. A surviving Advance turn must end with `DeadlockDetected` or `DeadlockCleared` (S-03).
- Documented: API gating is pending C-32; precondition for every API method except `restoreRun` (S-04, S-05).

## 0.2.0 — Gate 0 review round 1 (2026-11-23)
Fixes from the independent Gate 0 reviews (Claude R-02..R-11, Codex X-01..X-03):
- Validators never throw on hostile input: arithmetic and comparison checks run only after their numeric checks pass (X-01, R-02).
- Arrays must be dense (no holes or extra properties). Only **own** fields satisfy required-field checks (X-02, X-03, R-03).
- `canonicalJson` throws `ContractError` for sparse arrays, non-plain objects (Date, Map, Set, class instances) and cycles (R-04).
- Transcript cross-checks (R-05):
  - `pointsAwarded` must follow 02 R07 for the wave.
  - `RowAdvanced.previewId = RowInserted.previewId`.
  - `PreviewLocked.previewId > RowInserted.previewId`.
  - `LevelChanged` needs a `RowsCleared` in the same turn.
- **Stricter state (BREAKING for hand-made states)** (R-06):
  - GAME_OVER needs `turnNumber ≥ 1`.
  - `nextRow.previewId` must equal `nextPreviewId − 1`.
- **BREAKING:** the accepted `NewRunResult` now carries `rejection: null`, like `MoveResult` (R-11).
- Documented edge cases (R-07): `enumerateLegalMoves` with an unknown `blockId` returns `[]`; a malformed command is `MALFORMED_COMMAND`.

## 0.1.0 — Gate 0 (2026-11-23) — preliminary contract
- **BREAKING** (vs the foundation placeholder `0.0.0`): removed the generic `EngineCommand<T>` / `EngineEvent<T>` envelopes. Replaced by the typed `GameCommand` union and the `GameEvent` union. The event envelope now has `{type, turn, sequence, payload}`, where `sequence` is the 0-based position within a turn (it was a stream-wide position). No consumer used the removed types.
- Added the full type set for state, commands, results, events and fixtures (`CONTRACT_V0.md`).
- Added runtime validators, `canonicalJson`, `REJECTION_PRECEDENCE` and `rejectionStatus`.
- Added Gate 0 fixtures and exported them as `@prismline/game-contracts/fixtures/*`.

## 0.0.0 — Foundation (2026-11-23)
- Placeholder: `CONTRACTS_VERSION` and generic envelopes.
