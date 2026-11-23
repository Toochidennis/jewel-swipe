# Prismline Spec v2 — Consolidated Independent Audit

**Date:** 2026-11-23 · **Spec:** `docs/prismline/spec-v2/` (Master Handoff Pack v2.0, imported unchanged in commit `333a9d6`) · **Status:** for owner decision. No master document has been changed.

**Reviewers (independent; neither saw the other's findings):**
- **A — Claude Opus 5.5, medium** (`metaswarm-design-reviewer`, read-only). Transcript shows `claude-opus-5-5`, effort `medium`. Verdict: NEEDS_REVISION, 4 blockers / 15 important / 5 minor.
- **B — GPT-6.1 Sol, medium** via `scripts/codex-route.sh review`, read-only sandbox. Codex session `01a208ee…` shows `gpt-6.1-sol`, `reasoning_effort: medium`. Verdict: FAIL, 2 critical / 5 major / 4 minor.

**Consolidation:** done by the orchestrator (Opus), who read all 17 documents and checked each cited conflict against the text. Severity here: **BLOCKER** = resolve before Gate 0 is authorized or can exit; **IMPORTANT** = resolve before the named gate; **MINOR** = clarity. Where the reviewers rated the same issue differently, both ratings are shown with the reason for the final one.

Authority rule applied throughout: `00 §"Authority and conflict resolution"`, with `02_CANONICAL_RULES_V2.md` highest for game semantics.

---

## 1. Confirmed, implementation-ready requirements

Both reviewers agree these are complete and consistent. A also traced them by hand.

| Area | Reference | Notes |
|---|---|---|
| Board, bars, coordinates | 02 R01 | W=8, H=10, y down; lengths 1–4; occupancy derived; READY = no overlap, unsupported bars, full rows or occupied top row |
| Move legality | 02 R02, D004, D005 | `0 ≤ newX ≤ W−length`; whole swept path free; multi-cell slides allowed; rejection is non-mutating and uses no PRNG. GM-01..04 are testable as written |
| CR-001 conservation | 02 R03, 00 CR-001, D007 | A slide conserves row occupancy; gravity runs before the clear check. CLR-01 is testable |
| Gravity | 02 R04 | Synchronous one-cell ticks judged against the tick-start snapshot; one support cell holds the bar; X, length and ID never change. PHY-01..04 are testable |
| Waves and cascades | 02 R05 | Clear only at stable states; all full rows in one wave; settle and repeat until fixed point. CLR-03/04 |
| Insertion | 02 R06, 03 C | Shift y−1, insert exactly one locked row at y=9, gravity before clears. Grammar: 1–3 empty cells, ≥1 bar of length 1–2. (A, by reasoning: no bar can be at y=0 before the shift, so the shift never leaves the board) |
| Score and level | 02 R07, 03 A–B | Arithmetic checked: 100 / 250 / 200 / 700 / 450; SC-03 = 300. waveIndex runs across both pre- and post-insertion waves; level is display-only |
| Loss | 02 R08 | Judged only on the final resolved state; temporary y=0 contact is allowed (INS-03) |
| Turn transaction | 02 R09 steps 1–10, R11 | R12 golden example traced by hand: D falls to y9 x2–3, the row is 8/8, wave 1 = 100 |
| Preview stability | 03 D.7, RNG-02 | No rerolls after a preview is locked |
| Percentile index | 03 D.5 | `floor(0.60·(N−1))` equals `floor(3(N−1)/5)` for N ≤ 60 (A, by Node check) |
| Engine / Phaser boundary | 04 B, 10 "You must NOT do" | Fits the monorepo (both reviewers). Already enforced in the repo by ESLint, tsconfig and the import scan |

---

## 2. Findings

### BLOCKER

| ID | Finding | Evidence | Sources | Decision needed |
|---|---|---|---|---|
| **C-01** | Every ownership and purity path in the spec is obsolete for the monorepo (`src/core/**`, `src/presentation/**`, …). Gate 0 requires a "file ownership map". | 00 §"Ownership and change scope"; 07 Gate 0 "file ownership map", Gate 1 "`src/core` no Phaser/DOM imports"; 09 §"Core deliverable"; 10 §"You must NOT do"; 07 Gate 3 / 16 "core-contract v1" | A-02 (blocker), B-01 (major/blocker) | Approve the path mapping in §4 as a recorded change (CR) |
| **C-02** | MANIFEST lists `AGENTS.md`, `CLAUDE.md` and `MASTER_ALL_IN_ONE.md`, but they were not shipped. 16 says to place the pack's CLAUDE.md/AGENTS.md at the repo root, which would **overwrite** the repo's own files. | MANIFEST.json `files`, `single_file_master`; 00 §"Read order" items 16 and 18; 16 intro "place `CLAUDE.md` and `AGENTS.md` in the repository root"; 09 §"Stop conditions" "prerequisite files are missing" | A-01 (blocker), B-08 (minor) | **Blocker**, because 09 makes missing prerequisites a stop condition and 16 instructs an overwrite. Owner records that the repo's CLAUDE.md/AGENTS.md supersede the pack's, and that MASTER_ALL_IN_ONE is not required (or supplies the files) |
| **C-03** | Gate 0 lists Playwright and the 08 script slots. Repo policy installs Playwright at the start of the UI phase. `test:property`, `test:e2e`, `test:replay` and `simulate:seeds` don't exist. | 07 Gate 0 "Work … Vitest, fast-check, Playwright"; 08 §"Mandatory verification command slots"; repo CLAUDE.md §"Playwright quality gate"; tests/e2e/README.md | A-03 | Either Playwright moves to Gate 4 as a recorded deviation (08 §"If a test is impossible…" allows scheduling a later-gate check), or the package (not browsers) is installed at Gate 0. Also decide which script slots must exist at Gate 0 |
| **C-04** | 04 §I ("An implementation handoff requires … a frozen command/event schema … engine tests") read literally prevents starting Gate 1, because the freeze happens at Gate 3. | 04 §I; 04 §D "Contract freeze happens at Gate 3 … A preliminary contract exists at Gate 0"; 07 Gate 0 deliverables | B-02 (critical) | Owner confirms that §I is the prerequisite for the **Gate 4 (Codex) handoff**, and that Gate 0 needs only the preliminary contract and sample fixtures |
| **C-05** | Gate 0's "sample schema-valid state/command/event fixtures" can't be produced from the spec. Undefined: bar/preview ID scheme and counters, ID type (it decides "sorted block IDs" order), the `phase` enum and how deadlock is represented, `nextRow` in GAME_OVER, PRNG algorithm and `prngState` format, rejected-result shape, restore errors. | 02 R10 state list; R01 "IDs unique throughout a run"; R04 "sorted block IDs"; R09 steps 2, 8, 9; 04 D–E; 07 Gate 0 | A-04 (blocker), B-04 (major/blocker), B-05 (major/blocker) | **Gate 0 exit blocker** (resolving it is Gate 0 work). Claude, as contract owner, drafts a preliminary versioned schema during Gate 0; Codex reviews it; owner approves |

### IMPORTANT

| ID | Finding | Evidence | Sources | Needed by |
|---|---|---|---|---|
| **C-06** | **Order contradictions with the canon.** 05 §E says "show the movement, then show which row cleared, then gravity"; 04 §F's Advance transcript says "shift, insert, clear, gravity". 02 requires gravity **before** clear-checking after both slide and insertion. | 05 §E; 04 §F; 02 R03, R06, R09 steps 4 and 6 | B-03 (critical), A-07 (important) | **Errata before Gate 2.** Rated IMPORTANT, not BLOCKER: 00's hierarchy already settles it (02 > 04 > 05), and 10 §"Event-driven animation" says "Follow actual event order". Owner acknowledges the errata; golden transcripts follow 02 |
| **C-07** | **Deadlock is only reachable on an empty board** (A, by reasoning; orchestrator re-derived it). A READY row is never full, so any row with a bar has a bar next to an empty cell, and a 1-cell slide is always legal. After Advance on an empty board, the new row always has a legal slide. So "still deadlocked after advancing" and "multiple deadlock advances" can't happen, and "No blocks can slide" would show over an empty board. | 02 R08; 06 E "multiple deadlock advances"; 11 INS-05; 01 deadlock copy; 05 B.9 | A-06 | **Gate 2.** Owner confirms these are the intended semantics (no rule change proposed). INS-05 then uses an empty board, the 06 E case is marked unreachable, and the player copy is reviewed |
| **C-08** | Event transcript details are underspecified: ScoreChanged per wave or per turn; multi-level LevelChanged; `tickNumber` scope; BoardShiftedUp with no old bars; when DeadlockCleared fires; event-ID scope (per-turn IDs in 04 E vs the repo's stream-wide `sequence`); NewRun's events. | 02 R09 step 7, R10; 04 E–F; `packages/game-contracts/src/index.ts` | A-08, B-05 | Gate 2 golden transcripts |
| **C-09** | Command validation is underspecified: `expectedTurn` semantics and initial turn; rejection-reason enum and precedence; commands in GAME_OVER; AdvanceRow when not deadlocked; when `version_mismatch` applies. R09 says rejections return "equivalent state"; 04 D says state only "if accepted". | 02 R02, R09 step 2; 04 D | A-09 | Gate 1 |
| **C-10** | Gate 2 needs a full turn, including locking the next preview (R09 step 9) and INS-01 "preview P1", but the generator is Gate 3. CLR-02 asserts a score ("2/3") while scoring is Gate 3. Adding events later would change Gate 2 golden fixtures, which 11 forbids. | 07 Gates 2–3; 02 R09 step 9; 11 CLR-02, "Regression discipline" | A-10 | Gate 2. Decide the preview source (injected or stub) and whether score events are in the Gate 2 transcript; version fixtures |
| **C-11** | Generator definition gaps: the move-ranking heuristic; the "stack danger" metric; row-signature format; duplicate candidates and what "up to 24" means; how rows are built from the weights; PRNG algorithm and state. | 03 C, D.3–D.4; 02 R10; 07 Gate 3 | A-11, B-07 | Gate 3 (versioned balance sheet) |
| **C-12** | Candidate simulation "resolve[s] normally", but normal resolution generates another preview through candidate evaluation, so a straightforward implementation recurses. | 03 D.3; 02 R09 step 9; 11 RNG-05 | B-06 (major/blocker), A-11 | Gate 3. Define the stop boundary (e.g. after loss evaluation, step 8) and which outputs are ranked |
| **C-13** | Preview bar IDs: 02 says the ID is fixed at preview; 03 says IDs "may be assigned at actual insertion". The source of `styleId` is open; a cosmetic PRNG isn't in the R10 state, which breaks byte-identical replay. | 02 R06, R10; 03 C, D.1 | A-05 | Gate 0 schema / Gate 3 |
| **C-14** | The "curated three-row" start: is it one fixed fixture or seed-derived? NewRun's events are undefined. | 03 D.8 | A-12 | Gate 2/3 |
| **C-15** | Tutorial boards with scripted previews have no command path in the contract. | 03 D.8; 05 B.3; 04 D | A-13 | Before the Gate 3 contract freeze |
| **C-16** | Canonical serialization (key order, number format) and the checksum algorithm are undefined. `historyChecksum?` appears only in 04 E. The hash must be pure TS, because the engine bans Node `crypto` and has no WebCrypto types. | 02 R10; 04 E; 07 Gate 3 | A-14 | Gate 2/3 |
| **C-17** | **Repo gap:** engine purity rules don't block time or randomness (`Date`, `Math.random`, `setTimeout`), which 04 B forbids. | 04 B "never imports … time APIs"; `eslint.config.js` no-restricted-globals; `tests/integration/import-scan.ts` | A-15 (verified by orchestrator) | Gate 1 (a Claude-owned repo fix) |
| **C-18** | The 10k-seed protocol is undefined: turns per seed, move policy, runtime budget given 24×12 simulations per preview, and whether it is `simulate:seeds` or Vitest. | 11 RNG-01; 07 Gate 3; 03 F | A-16 | Gate 3 |
| **C-19** | Save/restore: whether a GAME_OVER snapshot is saved or restored; phase-aware validation; the restore invariant set; the older-version path; localStorage key ownership. | 02 R08, R10; 06 F | A-17 | Gate 3/4 |
| **C-20** | The ≥90/100 visual rubric has no named scorer or scoring anchors. | 05 H; 07 Gate 5 | A-18, B-10 | Gate 5 |
| **C-21** | **Repo gap:** root Vitest doesn't run `apps/web` unit tests, and coverage includes only `packages/*/src`. The adapter's duplicate-submit guard needs unit tests. | `vitest.config.ts`; 04 D | A-19 | Gate 4 |
| **C-22** | **Spec vs repo workflow** (found by the orchestrator). 07 says "There is **no automatic escalation after a fixed number of attempts**. Iterate until criteria pass". The repo's CLAUDE.md says "after 2 failed attempts by the owner, stop and escalate to the user", and metaswarm escalates the coder model after 2 failures. | 07 §"Gate escalation and iteration"; repo CLAUDE.md §"Ownership, routing…"; `.metaswarm/models.yaml` escalation | orchestrator | Gate 0. Owner confirms how they fit together: a model upgrade is not a gate escalation, and reporting to the owner after 2 failures doesn't waive or skip the gate |

### MINOR

| ID | Finding | Evidence | Sources |
|---|---|---|---|
| C-23 | "Frozen" contract at every phase entry vs a freeze only at Gate 3 | 07 Standard cycle 1; 04 D | A-20 |
| C-24 | Best-score delta is assigned to the engine, but the best score is shell data | 02 R09 step 7; 04 E | A-21 |
| C-25 | Terminology: "gaps" for empty cells; block vs bar (`blockId` vs `barIds`); "PRNG boundary" (RNG-04); GM-04 "pointer cancellation" is a UI concept; `level` is stored but derived | 03 C; 11; 04 F | A-22 |
| C-26 | `CONTRACT_VERSION` (spec) vs `CONTRACTS_VERSION` (repo); D033 listed after D035; "Phase 0–6" vs "Gate" | 07 Gate 0; 12 A; 13 | A-23 |
| C-27 | "Pinned dependencies" vs caret ranges. The lockfile pins exact versions and Phaser is exact `4.2.1`; confirm this satisfies 04 A | 04 A; `package.json` | A-24 |
| C-28 | No browser acceptance IDs for console errors, failed asset loads or visual regression (repo policy requires them) | 11 §"Browser/UI tests"; repo CLAUDE.md | B-09 |
| C-29 | Long-chain skip control: no activation mechanism or acceptance case | 05 E; 10 §"Event-driven animation"; 11 | B-11 |
| C-30 | The spec names "ChatGPT" as spec/acceptance reviewer and assumes no metaswarm tooling; actual roles are owner + Claude + Codex | 00 §"Ownership"; 04 C | orchestrator |
| C-31 | Where phase reports go (`reports/`, `issues/`, `changes/`) isn't decided for the monorepo | 07 §"Phase exit evidence"; 14 | A (mapping) |

---

## 3. Contradictions between authoritative documents (summary)

1. **Clear/gravity order:** 05 §E and 04 §F vs 02 R03/R06/R09 → C-06. 02 governs.
2. **Preview bar-ID timing:** 02 R06 vs 03 C → C-13.
3. **Rejected-result state:** 02 R09 step 2 vs 04 D → C-09.
4. **Implementation prerequisite vs Gate 3 freeze:** 04 §I vs 04 §D / 07 Gate 0 → C-04.
5. **Pack files vs repo:** 00, 16 and MANIFEST vs what was shipped and the repo's own CLAUDE.md/AGENTS.md → C-02.
6. **Spec workflow vs repo workflow:** 07 escalation vs CLAUDE.md → C-22. Gate 0 toolchain vs Playwright timing → C-03.

No contradiction was found **inside** `02_CANONICAL_RULES_V2.md`.

## 4. Spec layout vs current monorepo (proposed mapping; needs approval as a CR)

| Spec | Monorepo |
|---|---|
| `src/core/**` (engine, generator, replay, save schema) | `packages/game-engine/src/**` |
| contracts, `core-contract v1`, `CONTRACT_VERSION` | `packages/game-contracts/src/**`, `CONTRACTS_VERSION` |
| Engine unit/property tests | `packages/game-engine/tests/**` |
| Golden fixtures, "contracts and fixtures folder" | Proposal: `packages/game-contracts/fixtures/`, exported via a package subpath so web/tests read them by package name |
| Cross-package replay/parity tests | `tests/integration/**` |
| `src/presentation/**`, `src/ui/**`, `src/input/**`, `src/audio/**`, game adapter, browser shell | `apps/web/src/{presentation,ui,input,audio,adapter,shell}/**` (subfolders are Codex's proposal to make) |
| Browser E2E (Playwright) | `tests/e2e/**` |
| `reports/`, `issues/`, `changes/` | Proposal: `docs/prismline/{reports,issues,changes}/` (C-31) |
| Pack `CLAUDE.md` / `AGENTS.md` | Repo root CLAUDE.md / AGENTS.md (C-02) |
| 08 script slots | Exist: `typecheck`, `lint`, `test`, `build`, `test:coverage`. Missing: `test:property`, `test:e2e`, `test:replay`, `simulate:seeds` (C-03) |

## 5. Required updates to `@prismline/game-contracts`

The current package has only generic envelopes. Both reviewers derived the following list; exact names are proposals.
- **Versions:** `CONTRACTS_VERSION`, schema/rules/balance version types.
- **IDs:** `RunId`, `BarId` (type to decide), `PreviewId`, event id/sequence.
- **Data:** `Bar {id, x, y, length: 1|2|3|4, styleId}`, `RowDefinition`/preview, `GamePhase` (+ deadlock representation), `GameOverReason = 'TOP_ROW_OCCUPIED'`, `GameState`/snapshot (R10 fields + ID counters + `PrngState`), `LegalMove`.
- **Commands:** `NewRun`, `SubmitMove`, `AdvanceRow`, `RestoreRun`. **Queries:** `EnumerateLegalMoves`, `GetStateSnapshot`.
- **Results:** `MoveResult {status, newState?, events, rejection?}`, a `RejectionReason` enum, `RestoreResult`.
- **Events:** a discriminated union of the 13 events in 04 F, on the existing `EngineEvent` envelope.
- **Replay record:** `{runId, seed, versions, initialState, commands[], events[], finalState}`.
- **Pending decisions:** tutorial scenario/scripted-preview type (C-15); whether balance parameters are public or engine-internal.

## 6. Dependencies and sequencing risks

- Gate 2 depends on preview and score decisions that belong to Gate 3 (C-10). Decide this before Gate 2 fixtures exist, or they will need versioned rewrites.
- The Gate 3 contract freeze depends on C-08, C-09, C-11–C-16 and C-19. Any left open forces a post-freeze change request, which hits Codex's Gate 4.
- Gate 4 depends on: Playwright installed (C-03), a web unit-test harness (C-21), and fixtures shared by package name (§4).
- Gate 5 depends on the rubric scorer (C-20) and tutorial support (C-15).
- Gate 6 needs real Android and iPhone devices plus ≥10 human sessions. These are **owner-provided**; without them the gate is BLOCKED by design.
- **Tooling (found during this audit):** the metaswarm Codex adapter passes the whole review prompt as one command-line argument. On Windows (~32 KB limit), a review of a large diff fails with exit 126 (`context_too_large`), before any model call. Workaround used here: review from a worktree with an empty anchor commit, so Codex reads files directly. Future large reviews need the same approach.

## 7. Testable acceptance criteria per phase

| Gate | Testable as written | Gaps to close first |
|---|---|---|
| 0 | `npm ci`, build/typecheck/lint/tests, Phaser 4.2.1 MIT identified, lockfile, CI | C-01, C-02, C-03, C-04, C-05, C-22. "Schema-valid" has no schema format |
| 1 | GM-01..05, property tests on generated valid boards, no Phaser/DOM in the engine | C-09, C-17. Property tests need a READY-board generator |
| 2 | PHY-01..04, CLR-01..04, INS-01..04, gravity termination, one row per action | C-06, C-07 (INS-05 on an empty board), C-08, C-10, C-16 |
| 3 | SC-01..05, RNG-02/03/04, serialize/resume equality | RNG-01/05 need C-11, C-12, C-18. Also C-13, C-14, C-19 |
| 4 | UI-02..09, UI-15 desktop automation; tap-only and keyboard-only runs; real-phone check BLOCKED if unavailable | C-03, C-21, fixture sharing (§4), C-28 |
| 5 | UI-01, 06, 07, 10–12, 320×568 fit, asset provenance | C-20, C-15 (UI-10 tutorial), C-29 |
| 6 | Physical devices, ≥10 human sessions, 10k-seed policies, performance | Owner-provided resources |
| 7 | 13 checklist | Legal/brand checks are external |

## 8. PROPOSALS (not in spec)

These are kept separate from the specification. Nothing below changes a canonical gameplay rule.

| ID | Proposal | From |
|---|---|---|
| P1 | Integer arithmetic for the weights and the percentile (`floor(3(N−1)/5)`). Implementation guidance only | A |
| P2 | Golden fixtures in `packages/game-contracts/fixtures/`, exported via a package subpath | A |
| P3 | `phase: 'READY' \| 'GAME_OVER'` plus a derived `deadlocked` flag (equivalent to "no bars", see C-07) | A |
| P4 | A test-only injected preview queue for Gate 2 | A |
| P5 | Add `Date`, `Math.random`, `setTimeout`/`setInterval` and `crypto` to the engine purity rules and the scan | A |
| P6 | Reports, issues and CRs under `docs/prismline/` | A |
| P7 | Fairness simulation stops after loss evaluation (R09 step 8) and never generates a preview | A, B |
| P8 | The path mapping in §4 | A, B |
| P9 | Browser acceptance IDs for console errors, asset-load failures and visual regression | B |
| P10 | Scoring anchors and reference screenshots for the visual rubric | B |
| P11 | An accessible skip control with its own acceptance case | B |

## 9. Decisions requiring owner approval

1. **C-01 / P8:** approve the path mapping as a recorded change.
2. **C-02:** the repo's CLAUDE.md/AGENTS.md supersede the pack's (unshipped) copies; MASTER_ALL_IN_ONE is not required.
3. **C-03:** when Playwright is installed (Gate 0 vs Gate 4), and which script slots must exist at Gate 0.
4. **C-04:** 04 §I applies to the Gate 4 handoff; Gate 0 needs only the preliminary contract.
5. **C-05:** authorize Claude to draft the preliminary schema in Gate 0, with Codex review and owner approval.
6. **C-06:** acknowledge the 04 §F / 05 §E errata (02 governs).
7. **C-07:** confirm deadlock semantics (reachable only on an empty board).
8. **C-22:** reconcile the escalation policy.
9. **C-31 / P6:** where reports, issues and CRs live.
10. **Housekeeping:** the untracked duplicate `spec-v2/` at the repo root and the 8 identical ZIP copies in Downloads. Keep or delete (nothing deleted).
