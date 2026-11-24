# PHASE 0 GATE REPORT — Repo / toolchain / contract readiness

```
Phase: Gate 0 — Repo/toolchain/contract readiness (spec 07 §Gate 0)
Agent: Claude (Opus 5.5, orchestrator and Gate 0 lead); Codex (GPT-6.1 Sol, medium) independent reviewer
Date / timezone: 2026-11-23 (UTC)
Commit SHA: see §8 (report commit follows 63b8a6c)
Rules version / balance version / API contract version: rules 2.0 / balance 2.0 / @prismline/game-contracts 0.2.1 (preliminary)
System: Windows 11 Pro 10.0.26200, Git Bash; Node v26.3.0; npm 11.16.0; no browser used
Authorizing user instruction: "PRISMLINE — AUTHORIZE GATE 0" (owner message, 2026-11-23)
Spec: docs/prismline/spec-v2/ (Master Handoff Pack v2.0; 17 documents verified against MANIFEST.json)
```

**Status values (owner's Gate 0 instruction):**
- **PASSED:** executed, with evidence.
- **FAILED:** executed and failed.
- **DEFERRED:** scheduled for a named later gate, by approved decision.
- **PENDING USER DECISION:** needs the owner.

**Final status: GATE 0 CLOSED** (owner decisions recorded 2026-11-24, see §5). Every Gate 0 criterion is PASSED or owner-approved DEFERRED, and none is FAILED. **Gate 1 is not authorized**; it needs the owner's explicit authorization.

---

## 1. Gate 0 criteria

### 1a. Spec 07 §Gate 0 deliverables (read through PATH_MAPPING and ADR-0003)
| # | Requirement (07:18–21) | Status | Evidence |
|---|---|---|---|
| 1 | Reproducible `npm ci` | **PASSED** (local) | `npm ci --prefer-offline`: 150 packages, exit 0 (`reports/logs/PHASE_0/npm-ci.txt`) |
| 2 | Exact package lock | **PASSED** | Single root `package-lock.json`; `phaser` pinned `4.2.1`; no duplicate packages (foundation stage) |
| 3 | Pinned Phaser 4.2.1 standard MIT variant; version/licence identified | **PASSED** | `node_modules/phaser/package.json`: version 4.2.1, licence MIT; `LICENSE.md` "The MIT License (MIT) … Phaser Studio Inc." Standard Phaser, not Phaser AE (`apps/web` only) |
| 4 | TS strict, Vite, Vitest, fast-check | **PASSED** | `tsconfig.base.json` strict; Vite 8.3.8; Vitest 5.1.1; fast-check 4.11.0 |
| 5 | Playwright | **DEFERRED → before Gate 4** | Approved deviation ADR-0003. Not installed (neither package nor browsers) |
| 6 | Formatting/lint scripts | **PASSED** | `npm run lint`, `npm run format:check`: exit 0 (logs) |
| 7 | CI baseline / "working CI commands" | **PASSED locally; remote run DEFERRED (ADR-0011)** | `.github/workflows/ci.yml` runs `npm ci`, lint, format, typecheck, coverage and build. Each command passes locally (logs). The repository **has no git remote**, so GitHub Actions has never executed. That needs a remote/push (owner action) |
| 8 | Contracts and fixtures folder | **PASSED** | `packages/game-contracts/{src,fixtures,tests}`; fixtures exported as `@prismline/game-contracts/fixtures/*` |
| 9 | Core has no Phaser imports | **PASSED** | Enforced three ways: tsconfig (`lib: ES2022`, `types: []`), ESLint (Phaser, all Node built-ins, dynamic/non-literal imports) and the integration scanner. Probes in earlier stages proved each one. Note: the `Date`/`Math.random`/timer ban is OPEN for Gate 1 (C-17) |
| 10 | `CONTRACT_VERSION` | **PASSED** | `CONTRACTS_VERSION = '0.2.1'` (name mapped, PATH_MAPPING row 4) |
| 11 | File ownership map | **PASSED** | `docs/prismline/architecture/PATH_MAPPING.md` (CR-002); independently reviewed (§3) |
| 12 | Initial no-op build | **PASSED** | `npm run build`: exit 0. `apps/web/src/main.ts` boots an empty Phaser game |
| 13 | Change log | **PASSED** | `docs/prismline/contracts/CHANGELOG.md` (0.0.0 → 0.1.0 → 0.2.0 → 0.2.1) and commit history |
| 14 | Sample schema-valid state/command/event fixtures | **PASSED** | 6 fixtures, validated by `validateFixture`, in unit and integration tests |
| 15 | Confirmed links to v2 specs | **PASSED** | CLAUDE.md §"Specification and project records", AGENTS.md §"Specification" |

### 1b. Owner's Gate 0 completion requirements (§F)
| Requirement | Status | Evidence |
|---|---|---|
| Reviewed monorepo path mapping | **PASSED** | PATH_MAPPING.md (every spec path reference, with file:line). Verified complete by independent Claude reviewers in rounds 1 and 3; Codex rounds 1–3 found it consistent |
| Preliminary contracts and schema definitions | **PASSED** (provisional 0.2.1 approved, ADR-0008; gating resolved, ADR-0010) | `@prismline/game-contracts` 0.2.1; `docs/prismline/contracts/CONTRACT_V0.md` (all choices labelled [REP]/[OWNER]/[OPEN]/canonical) |
| Validated deterministic fixture format | **PASSED** | `ContractFixture` schema; canonical JSON; fixture tests |
| Documented simulation-order decision | **PASSED** | ADR-0005; `docs/prismline/errata/ERRATA.md` E-001 (04 §F), E-002 (05 §E) |
| Deadlock analysis with evidence | **PASSED** (Option A approved, ADR-0009) | `docs/prismline/analysis/DEADLOCK_ANALYSIS.md`: proof plus an exhaustive test over all 1,532 row tilings (6/6 pass). ADR-0009 needs the owner |
| Updated issue and decision register | **PASSED** | `docs/prismline/issues/ISSUE_REGISTER.md`, `docs/prismline/decisions/DECISIONS.md` (ADR-0001–0009) |
| Passing applicable unit and integration tests | **PASSED** | 268/268 tests; coverage 100% statements/branches/functions/lines (`test-coverage.txt`); codex-route 37/37 |
| Independent Claude and Codex review results | **PASSED (performed); see §3** | 3 Claude rounds (final: PASS), 3 Codex rounds (final: FAIL solely for C-32, `needs_user`) |
| Clean Git state and commit report | **PASSED** | §8 |
| This report | **PASSED** | `reports/PHASE_0_GATE_REPORT.md` |

### 1c. Owner decisions recorded in Gate 0 (§A–§B)
| Decision | Status | Record |
|---|---|---|
| C-01 path mapping | APPROVED → implemented | ADR-0001, PATH_MAPPING (CR-002) |
| C-02 agent instruction authority | APPROVED → recorded | ADR-0002 |
| C-03 Playwright timing / scripts | APPROVED deviation → recorded | ADR-0003; `test:e2e` DEFERRED (before Gate 4); `test:replay` DEFERRED (Gate 2); `simulate:seeds` DEFERRED (Gate 3); `test:property` covered by `npm run test` (08:46). No placeholder scripts |
| C-04 contract lifecycle | APPROVED → recorded | ADR-0004 |
| C-05 preliminary schemas | **APPROVED**: provisional contract 0.2.1 and sfc32 (with conditions) | ADR-0008 |
| C-06 gravity ordering | APPROVED → errata | ADR-0005, E-001, E-002 |
| C-07 deadlock | **APPROVED Option A** (canonical rules kept; frequency at Gate 3) | ADR-0009 |
| C-32 GM-03 gating | **APPROVED Option A**: GM-03 PARTIAL at Gate 1, completed at Gate 2 | ADR-0010 |
| Remote CI | **APPROVED**: local verification accepted; remote DEFERRED until GitHub is connected | ADR-0011 |
| Change-impact testing | **APPROVED** | ADR-0012 |
| C-22 escalation policy | APPROVED → CLAUDE.md updated | ADR-0006 |
| C-31 documentation locations | APPROVED → recorded | ADR-0007 |

---

## 2. Commands executed (raw logs in `reports/logs/PHASE_0/`, on the final tree)
| Command | Result |
|---|---|
| `npm ci --prefer-offline` | exit 0; added 150 packages |
| `npm run lint` | exit 0 |
| `npm run format:check` | exit 0 |
| `npm run typecheck` (root + 3 workspaces) | exit 0 |
| `npm run test:coverage` | exit 0; 10 files, **268 tests passed**; Statements 100% (469/469), Branches 100% (259/259), Functions 100% (83/83), Lines 100% (399/399) |
| `npm run build` | exit 0 (Phaser bundle-size warning, expected; code-splitting belongs to the UI phase) |
| `npm run test:codex-route` | exit 0; 37 passed, 0 failed |
| Spec integrity | All 17 `docs/prismline/spec-v2/` files match MANIFEST sha256 (re-verified by every reviewer); only the import commit touches that folder |
| Metaswarm agent drift / health | Generated agents up to date; Codex ready (codex-cli 0.166.0, logged in, model gpt-6.1-sol) |

**Not run:** GitHub Actions (no remote). Playwright/E2E (deferred, ADR-0003). `test:replay`, `simulate:seeds` (deferred).

## 3. Independent reviews (no reviewer saw another's findings)
| Round | Claude (fresh Opus 5.5 `metaswarm-adversarial-reviewer`) | Codex (GPT-6.1 Sol **medium**, read-only, via `codex-route.sh`) | Outcome |
|---|---|---|---|
| 1 (contract 0.1.0) | FAIL: R-01 major (GM-03 → C-32); R-02..R-12 minor/nit | FAIL: X-01 major (validators throw on hostile JSON); X-02/X-03 minor | Fixed → 0.2.0; R-01 escalated as C-32 |
| 2 (0.2.0) | **PASS**; S-01..S-06 minor/nit | FAIL: Y-01..Y-03 (density bypass, throwing getters, inherited wrapper field); Y-04 = C-32 `needs_user` | Fixed → 0.2.1 (Y-01 = S-01, so the reviewers disagreed on severity; fixing it settled that) |
| 3 (0.2.1) | **PASS**; T-01..T-08 minor/nit | FAIL **solely for C-32** (`needs_user`); Z-02 minor, Z-03 nit | Record errors fixed (G0-R3). Validator hardening → follow-ups F-01..F-05 |

Model verification from the logs:
- Codex sessions `01a20911`, `01a2091f`, `01a2092d`: `gpt-6.1-sol`, `reasoning_effort: medium`, sandbox `read-only`.
- Claude reviewer transcripts: `claude-opus-5-5`, effort `medium`.
- **No Sol session has run at any effort other than medium since the wrapper was introduced.**
- Delegations are logged in `.metaswarm/routing-log.jsonl`.

Notable defects found and fixed in Gate 0, each with a regression test:
- Validators could throw on hostile JSON.
- Sparse arrays passed validation. Array methods skip holes, and the first fix repeated that mistake.
- Inherited fields satisfied required-field checks.
- `canonicalJson` accepted non-plain values.
- Transcript cross-checks were missing: R07 points, preview ids, Advance endings, RowInserted grammar.
- The foundation ESLint rule blocked local files named like Node built-ins (`./constants`) (T-02).

## 4. Fixtures and golden data
| Fixture | Normative | Notes |
|---|---|---|
| `state.r12-ready` | no | Bars exactly per 02 R12; seed, PRNG and preview are samples |
| `command.r12-slide-b` | yes (relative to `state.r12-ready` ids) | B 2→4 |
| `transcript.r12-sample` | no | R12 turn: D falls 8→9, row 9 wave 1 = 100 (spec-derived); then a sample insertion and preview |
| `state.game-over-sample`, `command.new-run-sample`, `command.advance-row-sample` | no | Schema samples |

No golden physics fixtures yet; those are Gate 2.

## 5. Owner decisions (2026-11-24, "PRISMLINE — FINAL GATE 0 CLOSURE AND CHANGE-IMPACT TESTING")
1. **C-32 → Option A (ADR-0010).**
   - Gate 1: horizontal movement, legal-move validation, collision handling, bar position updates.
   - Gate 2: the complete committed turn.
   - **GM-03 is PARTIAL at Gate 1** and completed at Gate 2.
2. **ADR-0008 → approved.** `@prismline/game-contracts` 0.2.1 is the provisional Gate 1 contract until the Gate 3 freeze. sfc32 is accepted, subject to exact seed initialization, uint32 arithmetic, state serialization, fixed test vectors and replay reproducibility.
3. **ADR-0009 → Option A.** Canonical deadlock and Advance Row rules are kept; frequency is evaluated at Gate 3.
4. **Remote CI (ADR-0011).** Local verification accepted; remote DEFERRED until GitHub is connected. No remote or push without authorization.
5. **Change-impact testing (ADR-0012)** adopted; recorded in CLAUDE.md §5 and AGENTS.md.

**Closure checks (by change impact):**
- The closure commit changes documentation only, plus one TypeScript **doc comment** in `packages/game-contracts/src/types.ts`.
- Run: Prettier and ESLint on that file, and `tsc` for the contracts package.
- Not run: Vitest, coverage, build and wrapper tests, because no executable code changed. The §2 evidence (`e48bc29`; re-confirmed on 2026-11-24 during the metrics run at the same code) remains valid.
- No independent review, because no contract code or acceptance test changed: ADR-0010 places existing GM-03 verification across gates exactly as the owner specified.

## 6. Open items scheduled for later gates (not Gate 0 failures)
- **Gate 1:** C-17 (time/random API ban in the engine); F-05 (plain-object check in state validation).
- **Gate 2:** C-10 (preview source and score events in Gate 2 fixtures); F-01, F-02, F-04 (transcript hardening); `test:replay`.
- **Gate 3:**
  - C-11, C-12 (generator definition and recursion boundary); C-18 (10k-seed protocol); `simulate:seeds`
  - C-13 (`styleId` source); C-16 (checksum)
  - C-14 (curated start); C-15 (tutorial scenarios, before the contract freeze)
  - C-19, F-03 (restore/score consistency)
  - the NewRun transcript grammar
- **Before Gate 4:** Playwright; C-21 (web unit-test harness).
- **Gate 5:** C-20 (visual rubric scorer).
- **Tooling:** T-01 (the adapter's Windows command-line limit; workaround: review from an anchor worktree).

## 7. Unresolved risks and out-of-scope items
- **The contract is preliminary.** Gates 1–3 may change it through logged changes (ADR-0004). Codex must not start Gate 4 before the 1.0.0 freeze.
- **The deadlock result rests on R02 as written** and a hand-traced reachability example. How often deadlock happens in real play is unknown until Gate 3 simulation.
- **Disk:** about 6.2 GB free; the npm cache is 3.3 GB (not cleaned, by instruction).
- **Scope held:** no engine gameplay, rendering, animation, UI or assets were implemented; Playwright is not installed.

## 8. Commits in Gate 0
| SHA | Summary |
|---|---|
| `42c69c8` | Consolidated spec audit committed (owner §D.1) + routing log |
| `8e26fac` | Decisions (ADR-0001–0009), path mapping, errata, deadlock analysis + exhaustive test, issue register, CLAUDE.md/AGENTS.md |
| `4631281` | Preliminary contract 0.1.0: types, validators, canonical JSON, fixtures, tests; ESLint built-in fix |
| `92d759b` | Review round 1 fixes → 0.2.0 |
| `63b8a6c` | Review round 2 fixes → 0.2.1 |
| (this commit) | Round 3 record fixes, follow-ups F-01..F-05, logs, routing log, this report |

Prior, for reference: `13ac766` (spec stored byte-for-byte), `333a9d6` (spec import).

```
Agent recommendation: READY FOR REVIEW — all Gate 0 criteria PASSED or owner-approved DEFERRED
Independent reviewers: Claude Opus 5.5 (3 fresh instances) and Codex GPT-6.1 Sol medium (3 runs)
Owner gate decision: Gate 0 decisions APPROVED; closure instructed (owner message, 2026-11-24)
Owner approval date/record: 2026-11-24 — "PRISMLINE — FINAL GATE 0 CLOSURE AND CHANGE-IMPACT TESTING"
Next phase permission: NO — Gate 1 requires the owner's explicit authorization
```
