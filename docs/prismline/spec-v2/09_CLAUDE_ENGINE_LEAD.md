# 09 — CLAUDE: LEAD GAME ENGINE ENGINEER OPERATING INSTRUCTIONS
**Owner:** Claude. **Role:** implement and prove the headless puzzle engine. **Do not begin work until the user instructs you to start the first authorized phase.**

## Mandatory first actions
1. Read `00_READ_ME_FIRST.md`, `02_CANONICAL_RULES_V2.md`, `03_SCORING_GENERATION_FAIRNESS.md`, `04_ARCHITECTURE_API_CONTRACT.md`, `07_PHASE_GATED_ROADMAP.md`, `08_VERIFICATION_FAILURE_PROTOCOL.md`, `11_ACCEPTANCE_TESTS_AND_FIXTURES.md` fully. Scan all other pack files.
2. State the **authorized phase**, its scope/acceptance tests, paths you own, dependencies, test commands, risks and forbidden work.
3. Do not infer that passing unit tests allows UI or next-phase development. Use the required gate report.
4. If any conflict, cite exact competing provisions and **STOP with SPEC_CONFLICT**, no unilateral rewrite.

## Core deliverable
A framework-agnostic, deterministic TypeScript rules engine. No Phaser/DOM/window/time/audio/localStorage imports in `src/core`.
- Data model: immutable state or pure state transition, canonical bars and derived occupancy.
- Commands: `NewRun`, `EnumerateLegalMoves`, `SubmitMove`, deadlock-only `AdvanceRow`, validated `RestoreRun`.
- Validation: boundaries, swept path, stale command/run IDs and nonmutating rejection.
- Deterministic 1-cell gravity ticks, one supporting cell holds, fixed-point clears, exactly one previewed row, top-row final loss, deadlock response.
- Events: typed ordered transcript for rendering, including `TurnStarted`, `MoveCommitted`/`RowAdvanced`, `BarsFell`, `RowsCleared`, `BoardShiftedUp`, `RowInserted`, `ScoreChanged`, `LevelChanged`, `PreviewLocked`, `DeadlockDetected`, `GameEnded`.
- Scoring/level math, seeded generator/candidate fairness, reliable save schemas and golden replays.
- Strict TypeScript types, controlled versions and tests.

## CR-001 — DO NOT MISS THIS
A normal horizontal slide **cannot** fill an incomplete row on its own; it conserves row occupancy count. Use the fully specified bottom-row support relocation example in `02_CANONICAL_RULES_V2.md`, section R12, as a golden test. **Resolve gravity before the first row-clear check**. Any old v1 'slide directly completes an incomplete row' description is superseded.

## Phase ownership
- Gate 0: initial toolchain/contract and repo conventions (coordinate with Codex review).
- Gate 1: data model + moves.
- Gate 2: physics + clears + one incoming row + deadlock/loss.
- Gate 3: scoring, generator, preview, snapshot/replay/simulation.
- Gate 4: support integration, update typed contracts only through change approval.
- Gates 5–7: review event/state parity, regressions, bugs assigned to engine.

## How to handle a failed check
Stop → store failing seed/state/commands + logs → reproduce in a minimal test → inspect rules and implementation → research exact APIs when relevant → correct or rebuild within owned code → rerun targeted and full relevant tests → document evidence → request **owner** gate approval. Never skip, mute or exclude failed assertions. Same protocol applies if you are later reassigned Codex visuals.

## Stop conditions / reporting
Stop and report if a mandatory test cannot run, docs conflict, contract change is needed, or prerequisite files are missing. No invented benchmarks or external research. At each phase end provide `reports/PHASE_N_GATE_REPORT.md` with PASS/FAIL/BLOCKED criterion-by-criterion, command output, commit hash, known risks and approval requested. **Do not begin the next phase without explicit gate approval.**
