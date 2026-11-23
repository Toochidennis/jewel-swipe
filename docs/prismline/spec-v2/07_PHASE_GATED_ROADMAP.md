# 07 — STRICT PHASE ROADMAP & STOP-THE-LINE QUALITY GATES
**Policy:** Execution is **sequential**. A phase may have parallel *independent* tasks only if they don't violate ownership/contract rules; they cannot be marked complete until all acceptance checks pass. Each phase is an independently auditable deliverable.

## Standard cycle — REQUIRED in every phase
`READ CANON → RESEARCH RELEVANT API → WRITE PHASE PLAN → IMPLEMENT → TEST → INSPECT OUTPUT → PASS/FAIL RECORD → [IF FAIL: REPRODUCE → ROOT CAUSE → RESEARCH → CORRECT/REBUILD → RETEST ALL RELEVANT TESTS] → INDEPENDENT REVIEW → PROJECT OWNER GATE APPROVAL → NEXT PHASE`.

1. Phase entry requires prior signed `GATE_REPORT`, frozen current rules/contract and clean committed baseline.
2. Agent writes a **Phase Plan** listing scope, modified paths, tests, risks and what will not be touched.
3. Implement only phase scope; commit with meaningful IDs; identify source/asset licenses.
4. Execute **real commands** and save logs. Tests must fail if a regression is introduced; screenshots alone never establish logic correctness.
5. State `PASS`, `FAIL` or `BLOCKED` per criterion; attach evidence. Report exact version, commit SHA, platform.
6. If ANY P0 failure, or any mandatory test unrun/unverified: phase = **FAIL/BLOCKED**. Do not continue. Follow `08_VERIFICATION_FAILURE_PROTOCOL.md`.
7. Passing test suite + agent self-report is **candidate for review**, not automatic gate approval. Owner explicitly signs off or requests corrections.
8. A defect discovered in a later phase that breaks an earlier gate triggers **regression reopen** of affected earlier gates; fix and re-verify before advancing.

## Gate 0 — Repo/toolchain/contract readiness (Claude lead; Codex reviews)
**Entry:** User authorizes code development using this v2 master pack.
**Work:** Setup repo/branches, pinned Phaser 4.2.1 standard MIT variant, TS strict, Vite, Vitest, fast-check, Playwright, formatting/lint scripts, CI baseline; create contracts and fixtures folder; ensure core has no Phaser imports.
**Deliverables:** reproducible `npm ci`; exact package lock, `CONTRACT_VERSION`, file ownership map; initial no-op build; working CI commands; change log; sample schema-valid state/command/event fixtures; confirmed links to v2 specs.
**Gate:** clean install and build/typecheck/lint/tests executable; Phaser version/license identified; no version confusion; owner approves readiness.
**Fail:** fix build/dependency/license/contract blockers, rerun all Gate 0 commands; no gameplay phase before pass.

## Gate 1 — Pure board and legal moves (Claude)
**Work:** Bar/board model, occupancy, constraints, slide legality, swept path, move enumerator, no-op and stale-turn/run safeguards; no renderer.
**Gate:** unit tests for coordinates, lengths, ID uniqueness, no-overlap, boundaries, path blocking, long slides, invalid commands and no mutation; strict typecheck; `src/core` no Phaser/DOM imports; property tests with generated valid boards.
**Handoff:** immutable typed board snapshot, legal-moves API and green test logs.

## Gate 2 — Gravity, cascades, rising rows and top loss (Claude)
**Work:** synchronous gravity ticks; one-support rule; wave clearing AFTER gravity; row shift/insertion; post-insertion gravity/clear fixed point; deadlock Advance Row; top-row final loss; deterministic event transcript.
**Gate:** all golden physics fixtures in `11_ACCEPTANCE_TESTS_AND_FIXTURES.md` pass, including CR-001 conservation and constructed support-slide drop-fill example; no unbounded gravity/cascade; exactly one inserted row per accepted action; entire test suite green.
**Handoff:** versioned settled-state/event fixtures and replay logs; Codex may inspect APIs but not begin gameplay UI implementation before owner approval.

## Gate 3 — Scoring, procedural generation, save/replay (Claude)
**Work:** specified wave formula, prestige level, immutable previews, seeded generator and deterministic candidate ranking, restore validation, state checksums; fairness and randomized test instrumentation.
**Gate:** 10,000 seeds of structural row generation/invariant tests documented; golden replay suite; exact seed+commands match after serialize/deserialize; stable preview; score examples; no failed P0 properties; benchmark generator on representative hardware or document it as a later device-validation gate (do not fabricate mobile metrics).
**Handoff:** freeze `core-contract v1` and full fixture/event transcript to Codex. Any later contract change uses change-control protocol.

## Gate 4 — Browser graybox playable (Codex lead; Claude integration support)
**Work:** Phaser scenes, simple colored rectangles, game adapter (commands in, ordered events out), drag, tap-select and keyboard controls, next-row preview, score, pause, game-over, deadlock UI, save/resume. **No decorative polish necessary.**
**Gate:** desktop browser E2E covers one complete run, long drags, cancel/no-op, double submission, stale request, preview exact match, simulated reload mid-animation, game over, tap-only and keyboard-only complete playable sequence. Core tests remain green. Real small-phone browser test is necessary before claiming mobile completion; if unavailable, mark device checks BLOCKED, do not fake pass.
**Handoff:** tested playable URL/build, screenshots/video, test logs and bug list.

## Gate 5 — Original final UI, animation, audio, tutorial (Codex lead)
**Work:** Mineral Atelier art and visual system; home/tutorial/game/pause/help/settings/over/deadlock/error states; responsive layout, sound/reduced-motion/accessible controls; deterministic tween timeline from events; particles carefully budgeted.
**Gate:** rubric ≥90/100 (defined in UX doc) and **all mandatory functionality/accessibility criteria pass**; no clipped board or preview at 320×568; correct input in real browsers; animation interruption gracefully fast-forwards to authoritative state; licensed provenance for every asset; Claude reviews visual/game state parity. If below threshold, Codex researches/reworks; Claude fallback only after explicit scoped owner reassignment.
**Handoff:** visuals, design tokens, animation event catalog, proofs for different viewports, accessible operation and asset manifest.

## Gate 6 — Browser/real-device QA, performance, fairness beta (joint owners)
**Work:** 10k+ seed policies and distributions; risk outlier evaluation; at least 10 observed human sessions for comprehension/fairness; Android Chrome and iPhone Safari physical-device testing; accessibility with assistive technology; performance measurements; WebGL recovery, background/resume, audio unlock, save compatibility; security/hosting tests.
**Gate:** all P0 issues closed; quantified run-length/fairness results with research notes and approved balance version; measured performance relative to goals or explicit revised approved goals; no broken primary device flow; affected Gate 1–5 tests rerun after any fixes. Missing real device evidence => BLOCKED, not PASS.
**Handoff:** beta report, performance tables, issues and final risk register.

## Gate 7 — Release / deployment decision (owner sign-off)
**Work:** select/clear public name/domain/brand, asset/font/music licenses, privacy handling, final HTTPS production build, cache/offline update strategy, content/version integrity, release notes and rollback drill.
**Gate:** release checklist complete, production smoke tests and rollback tested; legal/privacy requirements reviewed as applicable; project owner explicitly approves **SHIP**. Otherwise **NO SHIP**.

## Phase exit evidence file format
Each phase must produce `reports/PHASE_<N>_GATE_REPORT.md` containing: date, responsible agent, exact commit SHA, version/OS/browser, scope, changed files, commands executed, raw log attachments, tests passing/failing/skipped, fixtures, screenshots/recordings when applicable, external-doc research URLs when a fix required, remaining risks, and owner verdict `APPROVED | REWORK | BLOCKED`.

## Gate escalation and iteration
There is **no automatic escalation after a fixed number of attempts**. Iterate until criteria pass; if repeat failures reveal a contradictory spec, architecture flaw, tool limitation, or impossible performance target, stop and submit `SPEC_CHANGE_REQUEST` with evidence. Do not hide a test failure by excluding the case or weakening an assertion. Owner may approve an explicit new target/version and authorize a re-test; an agent cannot quietly 'waive' the gate.
