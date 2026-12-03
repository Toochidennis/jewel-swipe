# Prismline Issue Register

Tracks audit findings (`docs/prismline/reviews/SPEC_V2_AUDIT.md`, C-xx), later review findings and bugs (`BUG_NNN.md`).
**Status values:**
- `RESOLVED` (decision or fix recorded)
- `OPEN (Gate N)` (must close before gate N)
- `PENDING USER DECISION`
- `DEFERRED (Gate N)` (scheduled verification)

| ID | Sev | Summary | Status | Resolution / owner |
|---|---|---|---|---|
| C-01 | BLOCKER | Obsolete spec paths | RESOLVED | ADR-0001, `architecture/PATH_MAPPING.md` (CR-002); independent review at Gate 0 |
| C-02 | BLOCKER | Pack CLAUDE/AGENTS/MASTER files not shipped; 16 says to overwrite repo files | RESOLVED | ADR-0002 |
| C-03 | BLOCKER | Gate 0 lists Playwright and script slots | RESOLVED (approved deviation) | ADR-0003; `test:e2e` DEFERRED (before Gate 4), `test:replay` (Gate 2) and `simulate:seeds` (Gate 3) implemented |
| C-04 | BLOCKER | 04 §I freeze vs Gate 3 freeze | RESOLVED | ADR-0004 |
| C-05 | BLOCKER | Missing schemas for Gate 0 fixtures | RESOLVED (owner-approved, ADR-0008) | ADR-0008, `contracts/CONTRACT_V0.md`, `packages/game-contracts` 0.2.x |
| C-06 | IMPORTANT | Clear/gravity order errata in 04 F, 05 E | RESOLVED | ADR-0005, `errata/ERRATA.md` E-001, E-002 |
| C-07 | IMPORTANT | Deadlock only reachable on an empty board | RESOLVED (ADR-0009 Option A; frequency measured at Gate 3) | `analysis/DEADLOCK_ANALYSIS.md` (proof plus exhaustive test), ADR-0009 |
| C-08 | IMPORTANT | Event cardinality and placement | RESOLVED (proposed) | CONTRACT_V0 §5; confirmed by Gate 2 golden fixtures |
| C-09 | IMPORTANT | Command validation, rejection shape | RESOLVED (proposed) | CONTRACT_V0 §4 |
| C-10 | IMPORTANT | Gate 2 needs preview and score before Gate 3 | RESOLVED (ADR-0013) | Fixture `PreviewSource`; factual transcripts, scoring all-or-nothing (contract 0.3.0) |
| C-11 | IMPORTANT | Generator definition gaps | RESOLVED (Gate 3) | ADR-0014 (owner questionnaire: "Gaps then bars", "Neutral package") |
| C-12 | IMPORTANT | Candidate-simulation recursion boundary | RESOLVED (Gate 3) | ADR-0014: one simulated turn per choice, stops after the loss check |
| C-13 | IMPORTANT | Preview id timing; `styleId` / cosmetic PRNG | RESOLVED (Gate 3) | Id timing: CONTRACT §1. `styleId`: deterministic cycle, no cosmetic PRNG (ADR-0016) |
| C-14 | IMPORTANT | Curated initial board | RESOLVED (Gate 3) | ADR-0015: one fixed board, rows 7–9 |
| C-15 | IMPORTANT | Tutorial scripted previews | RESOLVED for the contract (Gate 3); content DEFERRED (Gate 5) | ADR-0017: fixture `PreviewSource` and `fixture` replays, no contract change |
| C-16 | IMPORTANT | Canonical serialization, checksum | RESOLVED (Gate 3) | `canonicalJson`; `stateChecksum` FNV-1a 32 (ADR-0017) |
| C-17 | IMPORTANT | Engine purity doesn't block `Date`/`Math.random`/timers | RESOLVED (Gate 1; register updated at Gate 3) | ESLint determinism ban in `packages/*/src` (`eslint.config.js`), PHASE_1 report |
| C-18 | IMPORTANT | 10k-seed protocol | RESOLVED (Gate 3) | `tests/tools/simulate.task.ts`, `npm run simulate:seeds`; results in `reports/PHASE_3_GATE_REPORT.md` |
| C-19 | IMPORTANT | GAME_OVER save/restore policy | RESOLVED for the engine (Gate 3); UI DEFERRED (Gate 4) | ADR-0017: a GAME_OVER save restores and rejects commands; the resume UI is Gate 4 |
| C-20 | IMPORTANT | Visual rubric scorer and anchors | OPEN (Gate 5) | — |
| C-21 | IMPORTANT | `apps/web` unit tests outside root Vitest and coverage | PARTIAL (Gate 4) | `apps/web/tests` now run in root Vitest (17 tests). Coverage gate still measures `packages/*/src` only: whether the 100% policy covers UI code is an owner decision |
| C-22 | IMPORTANT | Escalation policy vs 07 | RESOLVED | ADR-0006; CLAUDE.md updated |
| C-23–C-30 | MINOR | Wording, naming, terminology | OPEN (advisory) | Folded into CR/errata as the gates touch them. C-26 naming handled by PATH_MAPPING row 4 |
| C-31 | MINOR | Documentation locations | RESOLVED | ADR-0007 |
| T-01 | MINOR | The metaswarm Codex adapter fails on Windows for large diffs (prompt is one command-line argument; exit 126) | OPEN (tooling) | Workaround: review from an anchor worktree with an empty diff. Plugin unchanged |
| T-02 | MAJOR (fixed) | The ESLint Node-built-in rule matched local files named like built-ins (e.g. `./constants`) | RESOLVED (Gate 0) | Exact-specifier regex in `eslint.config.js`; verified by probe |
| C-32 | MAJOR | 11 GM-03 (Gate 1, "one committed turn") vs 07: a committed turn includes Gate 2 work (02 R09, R11) | RESOLVED (ADR-0010 Option A) | GM-03 PARTIAL at Gate 1 (legality and X update), completed at Gate 2 (committed turn) |
| G0-R1 | MAJOR/MINOR (fixed) | Gate 0 review round 1: validators could throw (X-01/R-02); sparse arrays / inherited fields (X-02/X-03/R-03); canonicalJson strictness (R-04); transcript and state cross-checks (R-05/R-06); API edge cases (R-07, R-11) | RESOLVED (contract 0.2.0) | `review-fixes.test.ts`; CHANGELOG 0.2.0 |
| G0-R1b | MINOR (fixed) | NewRun transcript grammar undefined (R-08); dangling ADR reference (R-09); deadlock table counts not asserted (R-10) | RESOLVED | R-08 recorded as OPEN Gate 3 in CONTRACT_V0 §5 |
| G0-R2 | MAJOR/MINOR (fixed) | Gate 0 review round 2: hole plus extra property passed the density check (Codex Y-01, Claude S-01); throwing getters and proxies (Y-02/S-02); inherited transcript wrapper field (Y-03); RowInserted grammar and Advance ending (S-03); API gating and precondition labels (S-04/S-05); stale records (S-06) | RESOLVED (contract 0.2.1) | `review-fixes.test.ts` (round 2) |
| F-01 | MINOR | Transcript grammar: every RowsCleared needs a BarsFell since the last action, insertion or wave (02 R03 slide-only clear; Claude round 3 T-01) | RESOLVED (contract 0.3.0) | `transcript-contract.test.ts` |
| F-02 | MINOR | Transcript: inserted ids must be new; shifted ids must not include removed ids (T-02) | RESOLVED (contract 0.3.0) | `transcript-contract.test.ts` |
| F-03 | MINOR | State: score consistency with R07 (0 iff no rows; ≥ 100·rows; multiple of 50) (T-03) | RESOLVED (contract 1.0.0) | `gate3-contract.test.ts` |
| F-04 | NIT | PreviewLocked id should equal RowInserted id + 1 (T-04) | RESOLVED (contract 0.3.0) | `transcript-contract.test.ts` |
| F-05 | MINOR | `validateGameState` accepts objects with non-plain prototypes that `canonicalJson` rejects (Codex round 3 Z-02) | RESOLVED (contract 1.0.0) | Plain objects only in isRecord; `gate3-contract.test.ts` |
| G0-R3 | MINOR/NIT (fixed) | Round 3 records: deadlock test count (T-05/Z-03); R12 command normativity wording (T-06); NewRun rejection rows (T-07); log location (T-08) | RESOLVED | Documentation only |
| G3-01 | MAJOR (fixed) | `restoreRun` validated the original save but returned an unvalidated copy (non-enumerable field; getter failing on a later read) (Codex Gate 3 round 1) | RESOLVED (`cdf8ec4`) | Regression tests in `run.test.ts` |
| G3-02 | MINOR (fixed) | `simulate-seeds.sh` wrote logs into a directory it never created (round 1) | RESOLVED (`cdf8ec4`) | `mkdir -p` |
| G3-03 | MAJOR (fixed) | `restoreRun` checked versions on the original, returned the copy (round 2) | RESOLVED (`ac2af51`) | Regression tests |
| G3-04 | MAJOR (fixed, fix-induced) | The G3-03 fix's fallback reported version errors before `INVALID_SNAPSHOT` for an uncopyable save (round 3) | RESOLVED (`8d27955`) | Fallback removed; ADR-0017 order; round 4 PASS |
| T-03 | MAJOR (tooling) | Without `jq`, the metaswarm adapter's `emit_json` fallback escapes the raw log with bash string substitution: superlinear (≈n^2.6; 200 KB = 56 s). Gate 3 round 1 (455 KB log) spent 14.8 min after Codex finished | PENDING USER DECISION | No safe project-local fix (plugin unchanged; a `jq` emulator or trimmed log would change behavior/evidence). Proposed: install the official `jq` binary. Workaround: read the verdict from the Codex session rollout Update (Gate 4): `jq` now on PATH (WinGet); the adapter then fails differently ("jq: Argument list too long", raw log passed as one argument) and returns an empty result JSON for large runs, while Codex work and the adapter commit still complete. Results read from session rollouts and git |
| T-04 | MAJOR (tooling) | A sibling worktree whose `node_modules` entries are junctions to the main checkout also shared `node_modules/.vitest-cache` and `.vite`, so vitest in `../prismline-g5` ran the main checkout's transformed (uncommitted 3.0.0) contract modules: 20 false failures in the g5r10 web tests (2026-11-25) | RESOLVED | Each worktree keeps its own real `.vitest-cache` and `.vite` directories (only package folders are junctioned); g5 web tests 49/49 after the split. Main's cache cleared before the WU1 final run |
| P-01 | PLAYTEST CONCERN | Realized incoming rows skew to short bars and more gaps vs construction weights (Gate 3 sim: 1-cell bars 68% vs 35%; 3-gap rows 44.7% vs 30%) | OPEN (playtesting; owner) | Owner instruction 2026-11-24: record as a playtesting concern, not an automatic reason to change the generator. Any change needs owner approval and a new balance version (03 D.6) |
| G4-F1 | MAJOR (fixed) | Drag cancelled when the pointer left the grid (bottom-row drift, edge overshoot) (Opus Gate 4 review) | RESOLVED (`836677a`) | Clamp always; cancel only on >1.5-cell vertical departure, pointercancel, Escape; e2e edge/drift tests |
| G4-FU | MINOR/NIT | Gate 4 review follow-ups: vertical-cancel has no explicit feedback and cannot resume; resize e2e does not assert sprite/engine parity or resize during playback; keyboard focus outline dropped on resize; deadlock unit test mocks reconcile; clear feedback lost when a clearing turn deadlocks | OPEN (Gate 5 polish) | Opus re-review 9db3d76..836677a |
| D-01 | — | Real small-phone browser test (07 Gate 4) | BLOCKED (no physical device available) | Emulated mobile/320×568 viewports with touch only |
| CI-01 | — | Remote GitHub Actions never run (no remote) | DEFERRED (until GitHub is connected; ADR-0011) | Local verification accepted for Gate 0 |
| G5-O1 | MAJOR (owner) | Owner, 2026-12-02: the blocks do not look smooth like glass, and special blocks and their animations do not look special. The g5r13–g5r15 reviews passed glass that still read as glossy plastic (hard painted diagonal stripes, dull absorbing core), and a special was a plain bar with a small outline glyph. Owner: "use the recording" as the target | CLOSED, MERGED TO MAIN `f5c1412` (owner-directed, 2026-12-03) | Round g5r16 on `codex/gate5-visuals`: jewel glass rebuilt against the Jewel Sliding recording's material (lit mitred bevels, face glowing from inside, soft curved reflections, table cut on squares); specials become a set faceted stone in the type's colour with an aura, idle sparkle and an ignition flare; every special has its own particle layer (Nova debris and jolt, Beam column, Comet embers, Drill grit, Prism spectrum, Spark starburst, Surge arcs, Bounty coins, Magnet motes, Guardian bloom). Opus review FAIL (2 lifecycle blockers) -> fixed `c88490a` -> re-review PASS. e2e phone+desktop 61/61. Owner second pass (2026-12-02): jewels still poor, no cube marks, board-wide special animations -> g5r17 (`e41057a`+follow-up): reference cut, board waves; Opus PASS. Owner third pass (2026-12-03): jewels still had sharp edges, specials lacked a distinct, fun FX -> g5r18 `f8862e2`: smooth polished glass (blurred transitions, gloss, no facet lines), special name callouts, a board jolt on every special, glass shatter of cleared jewels, phone haptics; Opus PASS. Owner directed the merge to main |
