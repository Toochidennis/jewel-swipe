# Prismline Repository Decision Register (ADRs)

Repository- and process-level decisions taken during implementation. **Gameplay decisions live in the spec** (`docs/prismline/spec-v2/12_DECISION_REGISTER_AND_SOURCES.md`, `02_CANONICAL_RULES_V2.md`) and change only through a versioned change request (`docs/prismline/changes/`).

Status values: `APPROVED` (owner decision recorded) · `PROPOSED` (awaiting review/approval) · `PENDING USER DECISION` · `SUPERSEDED`.

Source of the owner decisions below: the owner's Gate 0 authorization message, 2026-11-23, resolving the audit `docs/prismline/reviews/SPEC_V2_AUDIT.md`.

---

## ADR-0001 — Monorepo path mapping (audit C-01) — APPROVED
**Decision:** spec paths map to the npm-workspaces monorepo exactly as in `docs/prismline/architecture/PATH_MAPPING.md` (CR-002). Engine → `packages/game-engine/`; presentation → `apps/web/`; shared types and event contracts → `packages/game-contracts/`; tests → their package or `tests/{integration,e2e}`.
**Consequence:** the canonical spec stays unchanged. Every spec path reference is read through the mapping.

## ADR-0002 — Agent instruction authority (audit C-02) — APPROVED
**Decision:** the repository's root `CLAUDE.md` and `AGENTS.md` are authoritative for agent operations and orchestration. They are not replaced by the pack's instructions, which reference unshipped `CLAUDE.md`/`AGENTS.md`/`MASTER_ALL_IN_ONE.md` (00:31–33, 16:2). `02_CANONICAL_RULES_V2.md` remains authoritative for game behavior, with the rest of the spec's authority order (00 §"Authority and conflict resolution") unchanged.
**Consequence:** the 16:2 instruction to place pack files at the repo root is not followed. MASTER_ALL_IN_ONE is not required.

## ADR-0003 — Playwright timing and Gate 0 script slots (audit C-03) — APPROVED DEVIATION
**Decision:** Playwright is **mandatory** but is installed (package and browsers, Chromium first) **before Gate 4 UI development begins**, not at Gate 0. This is an explicitly approved deviation from 07 Gate 0 "Work … Playwright".
The 08 command slots map to real scripts (PATH_MAPPING §4):
- `test:property` is part of `npm run test` (allowed by 08:46).
- `test:e2e` is deferred to before Gate 4.
- `test:replay` is deferred to Gate 2.
- `simulate:seeds` is deferred to Gate 3.

No fake or no-op scripts.
**Consequence:** Gate 0 reports these as **DEFERRED** with their target gate, not as PASSED.

## ADR-0004 — Contract lifecycle (audit C-04) — APPROVED
**Decision:**
- Preliminary engine/UI contracts are drafted at Gate 0 as `CONTRACTS_VERSION` `0.x`. They must be sufficient to start Gate 1 without ambiguity.
- They may evolve through Gates 1–3 by documented, reviewed changes, recorded in `docs/prismline/contracts/CHANGELOG.md`. Every breaking change is marked BREAKING.
- The stable integration contract is frozen as `1.0.0` at Gate 3, before Codex begins Gate 4.
- 04 §I's "frozen command/event schema" prerequisite applies to the **Gate 4 handoff**.

## ADR-0005 — Simulation order: spec 02 governs (audit C-06) — APPROVED
**Decision:** the order of slide, gravity, clear, insertion and loss is defined only by `02_CANONICAL_RULES_V2.md` (R03, R05, R06, R08, R09). Lower-priority wording that orders "clear" before "gravity" is **errata** (`docs/prismline/errata/ERRATA.md` E-001, E-002). Canonical mechanics are unchanged.

## ADR-0006 — Failure and escalation policy (audit C-22) — APPROVED
**Decision:**
1. Iterate on a failing gate criterion per 08 (investigate → research → fix/rebuild → retest). Gates are never waived.
2. After **two unsuccessful implementation attempts**, the orchestrator investigates the cause, documents the failure, and **requests the owner's decision** if changing owner, scope or strategy is necessary.
3. Never escalate automatically to Luna. GPT-6 Luna (xhigh) needs the owner's explicit authorization for the specific task.

Metaswarm's coder model escalation (Sonnet → Opus within Claude after 2 failed VALIDATE attempts) changes neither owner, scope nor strategy, so it stays automatic. It is recorded in the routing log.
**Consequence:** this reconciles 07 §"Gate escalation and iteration" ("no automatic escalation after a fixed number of attempts") with the repo's CLAUDE.md. The 2-attempt point triggers investigation and an owner decision, not a waiver or a skip.

## ADR-0007 — Documentation locations (audit C-31) — APPROVED
**Decision:** architecture decisions, audit findings, errata, the issue register and change records live under `docs/prismline/` (`architecture/`, `decisions/`, `reviews/`, `errata/`, `issues/`, `changes/`, `contracts/`, `analysis/`). Phase gate reports keep the spec's path: `reports/PHASE_<N>_GATE_REPORT.md` (and `reports/PHASE_<N>_PLAN.md`).

## ADR-0008 — Provisional contract 0.2.1 and sfc32 PRNG (audit C-05) — APPROVED
**Decision:** `@prismline/game-contracts` **0.2.1** is approved as the **provisional Gate 1 contract**. It stays provisional until the Gate 3 freeze (ADR-0004) and changes only through logged, reviewed changes (`docs/prismline/contracts/CHANGELOG.md`). Details: `docs/prismline/contracts/CONTRACT_V0.md` §1–§9 (labels [REP], [OWNER], [OPEN], canonical).
**sfc32** is accepted as the deterministic gameplay PRNG, **subject to** the following, all fixed and tested before generator use (Gate 3):
- exact seed initialization from the uint32 `seed`
- unsigned 32-bit arithmetic throughout
- the `{algorithm: 'sfc32', words: [4 × uint32]}` state serialization
- fixed published test vectors
- replay reproducibility (02 R10)

**Constraint:** implementing the contract must not introduce gameplay behavior; the canon (`02`) governs.
**Source:** Owner message "PRISMLINE — FINAL GATE 0 CLOSURE AND CHANGE-IMPACT TESTING", 2026-11-24.

## ADR-0009 — Deadlock / Advance Row (audit C-07) — APPROVED: Option A
**Decision:** keep the canonical deadlock rules (02 R08) and the Advance Row action unchanged. Don't create artificial deadlocks or change their behavior. Per `docs/prismline/analysis/DEADLOCK_ANALYSIS.md`, deadlock can only occur on an empty READY board, so INS-05 uses an empty-board fixture. The actual frequency in play is evaluated at **Gate 3** (`simulate:seeds`, 03 F "Deadlock/Advance Row incidence").
**Source:** Owner message "PRISMLINE — FINAL GATE 0 CLOSURE AND CHANGE-IMPACT TESTING", 2026-11-24.

## ADR-0010 — GM-03 split across Gates 1 and 2 (issue C-32) — APPROVED: Option A
**Decision:**
- **Gate 1** implements horizontal movement, legal-move validation, collision (swept-path) handling and correct bar position updates. Public API: `enumerateLegalMoves`, `validateSubmitMove`, `validateAdvanceRow`. The position update is an internal, pure board step, unit-tested.
- **Gate 2** implements the complete committed turn: gravity, row clears, cascades, the incoming row, and full turn resolution via `submitMove` / `advanceRow`.

**11 GM-03 is PARTIAL at Gate 1 and must not be marked fully passed there.** At Gate 1, verify that a valid 3-cell slide with a free path is accepted and changes the bar's X exactly once. At Gate 2, verify "one committed turn" (`turnNumber + 1`, exactly one rising row, R09/R11).
Canonical gameplay rules are unchanged. This decision only places verification at the right gate.
**Source:** Owner message "PRISMLINE — FINAL GATE 0 CLOSURE AND CHANGE-IMPACT TESTING", 2026-11-24.

## ADR-0011 — Remote CI (Gate 0 item 07 "working CI commands") — APPROVED: local verification accepted
**Decision:** for Gate 0, local verification is accepted (`reports/logs/PHASE_0/`). Remote GitHub Actions stays **DEFERRED until GitHub is connected**. No remote is created and nothing is pushed without the owner's authorization.
**Source:** Owner message "PRISMLINE — FINAL GATE 0 CLOSURE AND CHANGE-IMPACT TESTING", 2026-11-24.

## ADR-0012 — Change-impact testing — APPROVED
**Decision:** tests are chosen by the actual change impact (CLAUDE.md "Execution efficiency policy" §5). Documentation-only changes run no Vitest, coverage, build or wrapper tests unless a specific dependency justifies them. Full mandatory checks run once against the final candidate at phase acceptance. If code changes after that, rerun only the affected checks and any acceptance evidence the change invalidates.
**Source:** Owner message "PRISMLINE — FINAL GATE 0 CLOSURE AND CHANGE-IMPACT TESTING", 2026-11-24.

## ADR-0013 — Gate 2 preview source and scoring events (audit C-10) — APPROVED
**Preview source.**
- During Gate 2 the next preview comes from an explicit, deterministic **fixture sequence** (`fixturePreviewSource`, keyed by preview id) behind the `PreviewSource` interface. No temporary random generator; no `Math.random`, `Date` or timers.
- The committed turn consumes the already-locked `nextRow` (02 R06, R09 step 5). The source is asked for the **next** preview only after the turn is fully resolved and the run survived, so it can't influence the turn's physics.
- The engine validates the returned row (incoming-row grammar) and PRNG state.
- An exhausted fixture throws `PreviewSourceError`, so no data is invented and no state is returned.
- Gate 3's seeded generator implements the same `PreviewSource` interface: it receives the resolved board and `prngState`, and returns the row and the advanced `prngState`. `createEngine(source)` binds a source to the contract API shape.

**Scoring events.**
- Gate 2 implements physics and **factual** outcomes only. `RowsCleared` carries `waveIndex`, `rowIndices` and `removedBarIds`, with no `pointsAwarded`. There are no `ScoreChanged`/`LevelChanged` events, and `score`, `rowsClearedTotal` and `level` are left unchanged.
- The contract required a `ScoreChanged` after every wave and an R07 `pointsAwarded`. That dependency is resolved in contract **0.3.0**: scoring events are optional and **all-or-nothing per turn** (a scored turn must be complete), with no placeholder events.
- **Gate 3** adds the 02 R07 wave formula, level progression and `rowsClearedTotal`, and makes scoring mandatory in a later contract version.

**Source:** Owner message "PRISMLINE — AUTHORIZE GATE 2: COMPLETE TURN RESOLUTION", 2026-11-24.

## ADR-0014 — Production row generator (03 C–D; audit C-11, C-12) — APPROVED (owner questionnaire)
**Source:** Owner questionnaire during Gate 3 (2026-11-24), confirmed by the owner message "GATE 3 DECISION CONFIRMATION AND IMPLEMENTATION CONTROL". Recorded answer: Row build = "Gaps then bars (Recommended)"; Ranking = "Neutral package (Recommended)".

**Candidate construction ("gaps then bars").** Per draw: gap count by weight 1:15, 2:55, 3:30 (03 C); that many distinct empty cells chosen uniformly from the 8 (partial Fisher–Yates with unbiased `uniformInt`); each filled run split left to right into bars, each length drawn by weight 1:35, 2:35, 3:20, 4:10 restricted to lengths that fit the rest of the run. A draw with no bar of length 1–2 is discarded. Draws continue until 24 **distinct** rows (signature `x:len,…`) or 192 draws. Only this sampling consumes the gameplay PRNG (03 D.6); the engine never rerolls a locked preview (03 D.7).

**Evaluation ("neutral package", 03 D.3–D.4).** On the fully resolved board after the current turn:
- choices: every legal slide in canonical order (blockId, then targetX) if there are at most 12, else the 12 at indices `floor(k·N/12)`, k = 0..11; on a deadlocked board, Advance Row;
- each choice is simulated with the real turn physics (`playTurn`: slide, settle, shift, insert the candidate, settle) and stops after the loss check (no nested preview, no deeper search: the recursion boundary of C-12);
- survivable = the run continues; clearing = survivable with at least one wave; danger = the lowest `[stack height = 10 − top y (0 when empty), occupied cells]` over survivable choices.

**Ranking and selection (03 D.4–D.5).** Best first: survivable ↓, clearing ↓, danger ↑ (height, then cells), signature ↑. Candidates with no survivable choice are dropped when any candidate survives. Sorted worst → best, the pick is index `floor(3(N−1)/5)` (= `floor(0.60·(N−1))` in integer arithmetic). If no candidate survives, the best-ranked one is used and the normal loss rules apply.

**Implementation details (not owner choices, documented for review):** the generator uses the same `playTurn` as committed turns, with a non-recording `Transcript` (no events kept) for speed. Simulated inserted bars get ids above the board's maximum id. The 192-draw bound is a safety cap; at the measured discard rate (≈0.9 % of draws) 24 distinct rows took 24–25 draws in spot checks.

**Not done:** 03 E/F multi-policy fairness studies (greedy and lookahead policies, human sessions) are final-tuning work (03 I), not Gate 3.

## ADR-0015 — Curated starting board (03 D.8; audit C-14) — APPROVED (owner questionnaire)
**Source:** Owner questionnaire during Gate 3 (2026-11-24), confirmed by the owner message "GATE 3 DECISION CONFIRMATION AND IMPLEMENTATION CONTROL". Recorded answer: Start board = "One fixed board (Recommended)".

Every Classic run starts from the same three-row arrangement (rows 7–9), ids 1–6:
row 9: A x0, B x2, C x6 (length 2); row 8: D x2 on B, E x6 on C (length 2); row 7: F x6 (length 1) on E.
It is READY (no full row, all bars supported, top row empty) and has legal slides, so a run never starts deadlocked. Sliding B to x4 leaves D unsupported; D falls into row 9, which becomes full and clears (verified by `run.test.ts`). The seed only drives the PRNG and so the previews; the board is fixed. Fixture: `START_BOARD` in `packages/game-engine/src/engine.ts`, recorded in every seeded golden replay.

## ADR-0016 — Bar colours (styleId; 03 C, D.1; audit C-13) — APPROVED (owner questionnaire)
**Source:** Owner questionnaire during Gate 3 (2026-11-24), confirmed by the owner message "GATE 3 DECISION CONFIRMATION AND IMPLEMENTATION CONTROL". Recorded answer: Colours = "Deterministic cycle (Recommended)".

`styleId = (previewId + bar index in the row) mod 5` for generated rows; starting-board bars use `id mod 5`. Colour is a pure function of ids, so it needs no PRNG and replays byte for byte (02 R10). Consequence: 03 D.1's "independent cosmetic PRNG" is not needed and is not implemented. Game logic never reads `styleId` (03 C). The palette size (5) can change in a later balance version.

## ADR-0017 — Contract 1.0.0 (Gate 3 freeze; ADR-0004) — FROZEN (owner approved Gate 3 at `698a14b`, 2026-11-24)
- **Scoring is mandatory** (02 R07): every `RowsCleared` has `pointsAwarded` and is directly followed by its `ScoreChanged`. This replaces ADR-0013's Gate 2 factual transcripts (contract 0.3.0).
- **NewRun events** (turn 0): `PreviewLocked` for preview 1, optionally followed by `DeadlockDetected`; validator `validateRunStart`. With the fixed start board the deadlock form does not occur.
- **State checksum** (07 Gate 3; C-16): FNV-1a 32-bit over the UTF-8 canonical JSON, 8 lowercase hex digits (`stateChecksum`). It detects divergence; it is not a security hash. It is not stored in `GameState` (04 E `historyChecksum?` stays absent); replays record it per step.
- **Replay format (BREAKING):** `ReplayData` adds `previewSource: 'fixture' | 'seeded'` and per-step `stateChecksum`; `initialState` is `null` when the first step is a NewRun.
- **F-03:** `score` is 0 with no cleared rows, otherwise a multiple of 50 and at least 100 per cleared row. **F-05:** validators accept only plain objects (prototype `Object.prototype` or `null`), matching `canonicalJson`.
- **Restore policy (C-19, implementation assumption):** `restoreRun` reads the save once into a canonical JSON copy and checks and returns only that copy. Order: unreadable or not plain JSON data → `INVALID_SNAPSHOT`; `schemaVersion` present and ≠ 1 → `UNSUPPORTED_SCHEMA`; rules/balance version ≠ 2.0 → `UNSUPPORTED_VERSION`; anything else failing `validateGameState` → `INVALID_SNAPSHOT`. A GAME_OVER save restores (it is a valid state) and every command on it is rejected with `GAME_OVER`. Whether the UI offers to resume a finished run is a Gate 4 UI decision.
- **Tutorial previews (C-15):** no contract change: a scripted tutorial uses `createEngine(fixturePreviewSource(...))` and `previewSource: 'fixture'` replays. Tutorial content is Gate 5.
- **API:** `createEngine(source?)` returns the full `GameEngineApi` (default source: the seeded generator).

## ADR-0018 — Owner direction after the reference review (2026-11-25) — APPROVED
**Source:** owner messages 2026-11-25 ("the current game we have built is not accepted … strict and rigid order") and two questionnaires; analysis `docs/prismline/design/REFERENCE_ANALYSIS_AND_IMPROVEMENT_PLAN.md`.
- **Target:** match and exceed the quality of the reference game *Jewel Sliding – Block Puzzle* (owner's recording): composition, block material, motion timing, effects, feedback, audio character.
- **Art direction:** "Purple cosmic like reference" — a vivid violet/cosmic palette family. **Overrides spec 05 A's "Mineral Atelier … zero dependence on the original game's purple cosmic UI"** (spec file unchanged; this ADR governs). All artwork, mascots/emblems, sounds and music remain **original** — no copying of the reference's logo, astronaut mascot, background art, gem sprites, UI art, sounds or music.
- **Rise order:** unchanged (02 R09). The reference uses the same order (verified frame by frame); presentation makes the rise fast (≈ 130 ms) and overlaps it with the clear burst.
- **Scoring:** CR-003 (8 × rows × waves), rules/balance 2.1, contract 2.0.0 — approved; engine work by Claude with Codex review.
- **Music:** add an original, looping, low-fatigue track with its own volume (supersedes the earlier "no music" guidance).
- **Unity:** not adopted; stay on Phaser 4 + TypeScript (owner asked; orchestrator recommendation recorded in the session).

## ADR-0019 — Ten special blocks in the main game (2026-11-25) — APPROVED
**Source:** owner message 2026-11-25 ("we need like 10 special block with different effects and animations … begin build") and questionnaire answers.
- **Set:** Spark, Beam, Surge, Nova, Comet, Drill, Bounty, Prism, Magnet, Guardian, each unlocking by level (1 → 10). Reserve ideas (Echo, Saltire, Kin, Tide, Gale, Oracle) stay documented only.
- **Mode:** specials are part of the **main game** (no separate mode).
- **Colour:** colour-based effects are **allowed** (Prism); amends ADR-0016 "colour is cosmetic" for specials only; every special also carries a glyph (colour-blind safe).
- **Guardian:** included; amends the loss rule (02 R08) with a one-time save.
- Exact mechanics, events, generator decoration, scoring (CR-003 scale) and contract changes are specified in CR-004 before engine work; Claude implements the engine (TDD, goldens, 10k-seed simulation), Codex reviews it and builds the UI/VFX; Claude reviews the UI.
- Research inputs: `docs/prismline/design/SPECIAL_BLOCKS_PROPOSAL.md` and the Gate 5 special-blocks research (16 candidates, recommended 10, combos, VFX budgets).

## ADR-0020 — Fast unlocks and permanent player progression (2026-11-25) — APPROVED
**Source:** owner questionnaire answers 2026-11-25 ("Fast unlock by rows cleared"; "Permanent player level + kept unlocks"); CR-004 (Plan Review Gate passed, round 3).
- **Supersedes ADR-0019's "each unlocking by level (1 → 10)".** Special types unlock by **effective unlock rows** in this order: Spark 0, Beam 3, Surge 6, Nova 9, Comet 12, Drill 15, Bounty 18, Prism 21, Magnet 24, Guardian 27 (Guardian also needs turn ≥ 30 and its other CR-004 gates).
- **Permanent progression:** the UI keeps a profile `{lifetimeRows, lastCounted:{runId, turnNumber}}` separate from the save; Player Level = 1 + floor(lifetimeRows / 10), shown on the HUD emblem; it is never lost after a loss or Try again. Each run records its starting progress as `unlockBaseRows = min(lifetimeRows, 27)` in the NewRun command and GameState; effective unlock rows = min(27, unlockBaseRows + rowsClearedTotal). Score still resets every run; the per-run level (1 + floor(rowsClearedTotal / 10)) still drives the special row rate.
- **ADR-0014 amendment (declared):** decoration consumes the gameplay PRNG after the unchanged ADR-0014 selection; generator simulations run with a Guardian charge of 0; candidate styles are assigned (previewId + index) before evaluation so Prism is simulated with real colours.
- **Compatibility (owner accepts):** schema-1 saves (rules 2.1) cannot be restored; the game starts a new run with a notice. Rules/balance 2.2, schema 2, contract 3.0.0.
- `docs/prismline/design/SPECIAL_BLOCKS_PROPOSAL.md` is superseded by `docs/prismline/changes/CR-004-special-blocks.md`.

## ADR-0021 — CR-004 WU9 balance decisions after the first simulation (2026-11-29) — APPROVED
- **Context:** 1,000-seed greedy-1 runs (`reports/logs/CR004/greedy1-2.1-base0`, `greedy1-2.2-base0`): Drill fizzled `NO_TARGET` 85 % (most clears are on row 9, where nothing is below), Beam 39 % (`BEAM_RANGE` 4), bonus share median 17.0 % (p90 21.5 %). Generator p99 0.92 × the 2.1 baseline (pass).
- **Owner decisions (questionnaire, 2026-11-29):**
  1. **Drill (rules):** a column with nothing below the Drill hits its nearest bar above instead (CR-004 §5.6 amended).
  2. **Beam (balance):** `BEAM_RANGE` 4 → 9, reaching the top of the board.
  3. **Bonus share target:** the median target is relaxed from ≤ 15 % to ≤ 20 %; p90 stays ≤ 25 %.
  4. **Simulation scale:** greedy-1 runs use seeds 1..1000 (CR-004 §11.4 amendment).
- Rules/balance stay '2.2' and contract 3.0.0 until release (CR-004 §12); the Beam rows validator now accepts rows 0..8 (CHANGELOG).

## ADR-0022 — Claude completes the game while Codex is unavailable (2026-11-30) — APPROVED (owner), review substitute PROPOSED
- **Source:** owner message 2026-11-30 ("i want us to complete all before we run .. i'm out of codex .. seems like you would be the one to complete the game .. still follow the rules").
- **Owner decisions:**
  1. **Ownership (ADR-0006 change of owner):** Claude takes over the remaining `apps/web` work (Gate 5 g5r15 and later UI/VFX) from Codex, on branch `codex/gate5-visuals` in `../prismline-g5` (existing history kept; new commits are Claude's).
  2. **Order:** finish WU9 (greedy runs, report, owner sign-off), g5r15 and its review before the game is started on localhost for the owner.
  3. **All other rules stand:** TDD, 100 % coverage, Playwright gate, VISUAL_ACCEPTANCE_STANDARD, gate discipline, independent review.
- **Independent review without Codex (orchestrator proposal, pending owner confirmation):** each review Codex would have done is done by a fresh-context Opus `metaswarm-adversarial-reviewer` that did not write the code; UI reviews include Playwright screenshots. Implementer and reviewer are always separate agents.
- Ends when Codex is available again; the owner decides whether ownership returns.

## ADR-0023 — CR-004 WU9 second tuning: Beam/Drill nearest-bar fallback (2026-11-30) — APPROVED
- **Context:** final-candidate runs (`reports/logs/CR004/greedy1-2.2-base{0,27}`, `random-2.2-base{0,27}`): greedy-1 Beam fizzles `NO_TARGET` 39.8 %, unchanged by `BEAM_RANGE` 9 (ADR-0021). The root cause is that the 1–2 columns above the Beam are empty on the low boards greedy-1 keeps, not the range. Drill fizzles 29.8 % (was 85 %). Target ≤ 20 %. Random play ≤ 8.9 %.
- **Owner decisions (questionnaire 2026-11-30, rule restated and confirmed):**
  1. **Beam fallback (rules):** if a Beam's columns above hold no target, it removes the **one** bar nearest the Beam's footprint instead.
  2. **Drill fallback (rules):** the per-column scan (below, then above) is unchanged; only if **no** column hits anything does it remove the **one** nearest bar.
  3. **Nearest:** the smallest cell distance `max(0, b.x − x1, x0 − (b.x+len−1)) + |b.y − y|` between bar and footprint; ties → smaller `y` (higher), then smaller id. Either kind fizzles `NO_TARGET` only when `S` is empty. The UI shows the beam/drill bending to that bar.
  4. **Bonus share:** the random base-0 p90 of 30 % (target ≤ 25 %) is accepted: it occurs only in short, low-score random runs; medians and greedy runs are within target. No Spark change.
- Contract stays 3.0.0 (pre-release, CHANGELOG): `beam` and `drill` areas gain the required `fallback: BarId | null`. All five WU9 runs are repeated on the new candidate.

## ADR-0024 — CR-004 balance '2.2' signed off (WU9, 2026-11-30) — APPROVED
- **Source:** owner message 2026-11-30 ("approved"), after `reports/CR004_WU9_REPORT.md`.
- **Signed off:** every CR-004 §2.2 balance row as written, including the Spark, Bounty and Surge bonuses and the resonance bonus. The simulation is on candidate `db616f7`, with ADR-0021 and ADR-0023.
- **Results:** every §11.4 target passes. Validity failures 0. Beam/Drill fizzles 3.7 % / 2.7 % (greedy). Generator p99 0.99 × the 2.1 baseline. The random base-0 bonus p90 of 30 % is accepted (ADR-0023).
- **Simulation budget (owner, 2026-11-30):** future re-checks use 2,000 random seeds and 1,000 greedy seeds, unless the owner asks for the full protocol.
