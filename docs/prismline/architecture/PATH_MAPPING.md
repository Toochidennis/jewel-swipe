# Spec v2 → Monorepo Path Mapping (CR-002)

**Status:** APPROVED by the owner (Gate 0 authorization, 2026-11-23, decision C-01). Pending independent review in Gate 0.
**Scope:** location and naming only. No gameplay rule changes. The canonical spec in `docs/prismline/spec-v2/` stays unchanged; this document translates its locations to the current npm-workspaces monorepo.

Read every spec reference to a path, folder or artifact through this table. Where the spec and this table disagree on a **location**, this table wins. On **behavior**, the spec always wins (`02_CANONICAL_RULES_V2.md` first).

## 1. Source and ownership paths

| # | Spec reference (file:line) | Spec text | Monorepo location | Owner |
|---|---|---|---|---|
| 1 | 00:52, 10:20 | `src/core/**` | `packages/game-engine/src/**` | Claude |
| 2 | 07:25, 09:11 | `src/core` no Phaser/DOM/window/time/audio/localStorage | `packages/game-engine/src/**` **and** `packages/game-contracts/src/**`. Enforced by tsconfig (`lib: ES2022`, `types: []`), ESLint and `tests/integration/workspace.test.ts` | Claude |
| 3 | 00:52, 04 §C | "contracts", typed command/result/event contracts | `packages/game-contracts/src/**` (`@prismline/game-contracts`) | Claude (proposes); Codex acknowledges; owner approves |
| 4 | 07:19 | `CONTRACT_VERSION` | `CONTRACTS_VERSION` exported by `@prismline/game-contracts` (same meaning; the repo name is kept) | Claude |
| 5 | 07:36, 16:10 | `core-contract v1` | `@prismline/game-contracts` at `CONTRACTS_VERSION` `1.0.0`, frozen at Gate 3 (ADR-0004) | Claude |
| 6 | 07:18, 11:2 | "contracts and fixtures folder", "repo fixtures" | `packages/game-contracts/fixtures/**` (JSON), published as the `@prismline/game-contracts/fixtures/*` subpath so web and tests read them by package name | Claude |
| 7 | 00:52, 04 §C | headless tests, engine unit/property tests | `packages/game-engine/tests/**`; contract tests in `packages/game-contracts/tests/**` | Claude |
| 8 | 00:52, 04 §C | generator, replay, save schema, balance instrumentation | `packages/game-engine/src/**` (schema **types** in `packages/game-contracts`) | Claude |
| 9 | 00:53 | `src/presentation/**` | `apps/web/src/presentation/**` | Codex |
| 10 | 00:53 | `src/ui/**` | `apps/web/src/ui/**` | Codex |
| 11 | 00:53 | `src/input/**` | `apps/web/src/input/**` | Codex |
| 12 | 00:53 | `src/audio/**` | `apps/web/src/audio/**` | Codex |
| 13 | 00:53, 04:24, 07:39 | "Phaser adapter", "Typed game adapter" | `apps/web/src/adapter/**` | Codex (Claude supports integration, 09 Gate 4) |
| 14 | 02:79, 04:20, 04:54, 04:74 | "Browser shell" (menus, storage, settings, `runId`, best score) | `apps/web/src/shell/**` | Codex |
| 15 | 00:53 | visual assets | `apps/web/public/**` (with an asset/licence manifest at Gate 5) | Codex |
| 16 | 00:53, 04 §C, 07 Gate 4 | E2E UI tests (Playwright) | `tests/e2e/**` (Playwright installed before Gate 4, ADR-0003) | Codex |
| 17 | 11, 07 Gate 2–4 | cross-package replay, parity and integration tests | `tests/integration/**` | Claude (engine parity); Codex (UI parity) |

The `apps/web/src` subfolders in rows 9–14 don't exist yet. Codex creates them at Gate 4.

## 2. Process artifacts

| Spec reference | Spec path | Monorepo location |
|---|---|---|
| 07:58, 09:35, 14:20, 16:5 | `reports/PHASE_<N>_GATE_REPORT.md` | **`reports/PHASE_<N>_GATE_REPORT.md` at the repo root (kept as specified, ADR-0007)** |
| 14:4 | `reports/PHASE_N_PLAN.md` | `reports/PHASE_<N>_PLAN.md` |
| 07:10, 07:58, 08:20 | "save logs", "raw log attachments" | `reports/logs/PHASE_<N>/` |
| 14:50 | `issues/BUG_NNN.md` | `docs/prismline/issues/BUG_NNN.md`, indexed in `docs/prismline/issues/ISSUE_REGISTER.md` |
| 14:66 | `changes/CR_NNN.md` | `docs/prismline/changes/CR_NNN.md` (CR-001 is in the spec; CR-002 is this document) |
| 07:19 "change log" | change log | `docs/prismline/contracts/CHANGELOG.md` (contracts) and git history |
| 12 | decision register | spec decisions stay in `12_DECISION_REGISTER_AND_SOURCES.md`; repo decisions are in `docs/prismline/decisions/DECISIONS.md` |
| — | errata | `docs/prismline/errata/ERRATA.md` |

## 3. Pack files and agent instructions

| Spec reference | Spec item | Monorepo |
|---|---|---|
| 00:31, 16:2, MANIFEST | pack `CLAUDE.md`, `AGENTS.md` ("place … in the repository root") | **Not used.** The repo's own root `CLAUDE.md` and `AGENTS.md` are authoritative for agent operations (ADR-0002). These pack files were never shipped. |
| 00:33, MANIFEST `single_file_master` | `MASTER_ALL_IN_ONE.md` | Not shipped and not required (ADR-0002). The 17 numbered documents are the complete specification. |
| 00 §"Read order" | the pack itself | `docs/prismline/spec-v2/` (byte-identical to the supplied ZIP; hashes in `MANIFEST.json`) |

## 4. Verification command slots (08:42–51) — ADR-0003

| Spec slot | Monorepo | Status at Gate 0 |
|---|---|---|
| `npm ci` | `npm ci` (CI runs it on every push/PR) | Exists |
| `npm run typecheck` | `npm run typecheck` (root + all workspaces) | Exists |
| `npm run lint` | `npm run lint` | Exists |
| `npm run test` | `npm run test` (Vitest) | Exists |
| `npm run test:property` | **Part of `npm run test`**: fast-check suites run inside Vitest, which 08:46 allows ("may be part of Vitest"). No separate script, to avoid a duplicate alias. | Covered by `test` |
| `npm run build` | `npm run build` (Vite production build of `apps/web`) | Exists |
| `npm run test:e2e` | To be added with Playwright | **DEFERRED → before Gate 4** (ADR-0003) |
| `npm run test:replay` | `npm run test:replay` (replays every `replay.*.json` golden fixture byte for byte) | **Exists since Gate 2**; extended at Gate 3 |
| `npm run simulate:seeds` | To be added with the generator | **DEFERRED → Gate 3** (≥10,000 seeds) |
| — (repo) | `npm run test:coverage` (coverage gate), `npm run format:check`, `npm run test:codex-route` | Exist |

No placeholder or no-op scripts are created for the deferred slots.
