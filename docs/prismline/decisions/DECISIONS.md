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

## ADR-0008 — Preliminary contract representation choices (audit C-05) — PROPOSED
Implementation-contract choices drafted by Claude for `@prismline/game-contracts` `0.2.1`. They are not gameplay rules. Details and rationale: `docs/prismline/contracts/CONTRACT_V0.md` §1–§9; each choice there is labelled [REP], [OWNER], [OPEN] or canonical (a restated spec rule). Each choice is marked there as either *representation only* (no behavior impact) or *needs owner decision*.
**Status:** pending independent Claude and Codex review in Gate 0, then owner approval at the Gate 0 decision.

## ADR-0009 — Deadlock / Advance Row reachability (audit C-07) — PENDING USER DECISION
See `docs/prismline/analysis/DEADLOCK_ANALYSIS.md`. No gameplay change is made. The Advance Row action stays in the contract.
