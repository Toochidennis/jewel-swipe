# PROJECT PRISMLINE — MASTER HANDOFF PACK v2.0
**As of:** 23 November 2026  
**Status:** Design baseline ready; implementation happens ONLY after the user directs an agent to begin.  
**Audience:** Claude (engine), Codex (presentation), project owner (gate approvals), ChatGPT (research/spec review).  
**Working codename:** Project Prismline. Not a cleared public product name.

## The one rule that governs all work
**BUILD → VERIFY → RECORD EVIDENCE → (IF FAIL: INVESTIGATE → RESEARCH → FIX/REBUILD → REVERIFY) → REQUEST GATE APPROVAL → ONLY THEN NEXT PHASE.**

A failed or unverified requirement blocks progression. Neither agent can approve its own gate. A passing local unit test does not replace browser/device tests required by a later gate. If a tool, device, official documentation, or integration partner is unavailable, report `BLOCKED` with evidence; never invent passing tests or advance by assumption.

## What we are making
An **original** portrait-first web 2D sliding-block survival puzzle, based on the *genre* of horizontal jewel sliders, not on any proprietary game code or visual assets. 8 columns × 10 rows. Horizontal bars 1–4 cells long. Gravity and row-clearing are custom deterministic TypeScript. One accurately previewed incoming bottom row per valid move; no timer; no ads, power-ups, accounts, or multiplayer in v1. Better fairness, touch accuracy, and accessible non-drag controls are key differentiators.

## Read order / source of truth (ALL included)
1. `00_READ_ME_FIRST.md` — mission, precedence, safety, workflow.
2. `01_PRODUCT_GDD.md` — full product definition and scope.
3. `02_CANONICAL_RULES_V2.md` — **highest authority** for puzzle semantics, corrected mathematical invariant.
4. `03_SCORING_GENERATION_FAIRNESS.md` — reward formulas, generation, tuning/testing.
5. `04_ARCHITECTURE_API_CONTRACT.md` — tech stack, state, typed command/event protocol, ownership.
6. `05_UI_UX_MOTION_AUDIO.md` — design, screens, gestures, animation, sound.
7. `06_QA_RELEASE_RISKS.md` — baseline quality/release requirements.
8. `07_PHASE_GATED_ROADMAP.md` — phase entry/exit gates, dependencies, responsibilities.
9. `08_VERIFICATION_FAILURE_PROTOCOL.md` — PASS/FAIL/BLOCKED, evidence, research-and-rebuild loop.
10. `09_CLAUDE_ENGINE_LEAD.md` — Claude instructions and stop conditions.
11. `10_CODEX_UI_ANIMATION.md` — Codex instructions and stop conditions.
12. `11_ACCEPTANCE_TESTS_AND_FIXTURES.md` — golden cases and cross-agent checks.
13. `12_DECISION_REGISTER_AND_SOURCES.md` — decisions, corrections, known unknowns, sources.
14. `13_RELEASE_CHECKLIST.md` — ship/no-ship checks and risks.
15. `14_HANDOFF_REPORT_TEMPLATES.md` — exact agent reporting and sign-off forms.
16. `CLAUDE.md` and `AGENTS.md` — brief root-level agent entry instructions.
17. `16_AGENT_START_MESSAGES.md` — ready-to-paste launch messages for agents at the correct gates.
18. `MASTER_ALL_IN_ONE.md` — complete concatenation of all canonical documents (use instead of multiple attachments if desired).

## Authority and conflict resolution
1. Explicit newer direction from the project owner (after documented change approval).
2. This v2 pack's `02_CANONICAL_RULES_V2.md` for game semantics.
3. This v2 pack's `03_SCORING_GENERATION_FAIRNESS.md` for scores, levels, generation.
4. `04_ARCHITECTURE_API_CONTRACT.md` for interfaces and ownership.
5. `05_UI_UX_MOTION_AUDIO.md` for presentation.
6. `07_PHASE_GATED_ROADMAP.md` + `08_VERIFICATION_FAILURE_PROTOCOL.md` for workflow and progression.
7. Other v2 pack documents (test specifications elaborate on the canon but never rewrite it).
8. Previous pre-production v1 and earlier research materials **for evidence and history only; superseded where inconsistent**.

Stop with `SPEC_CONFLICT` rather than silently choosing when two current v2 rules contradict one another; propose a narrowly scoped change. No code change to an authoritative mechanic without a versioned change request, updated tests, and owner approval.

## Important correction from earlier research (CR-001)
**Normal horizontal slides preserve the count of occupied cells in the moved block's row.** Therefore a non-full row cannot become full **solely** through a horizontal slide of a one-row bar. Earlier descriptions suggesting such a direct fill were geometrically wrong. In our first-release rules, row clears normally arise when a piece drops into a gap **after support moves** or during gravity after an incoming row. The engine may defensively scan for full rows, but it must not invent a direct-clear effect. All v2 docs and tests use this correction.

## Ownership and change scope
- **ChatGPT / project owner:** research, canonical specs, adjudication, gate reviews, release sign-off. ChatGPT advice alone is not a test execution or owner approval.
- **Claude:** `src/core/**`, contracts, headless tests, generator, replay, save schema, balance instrumentation. Defines the authoritative contract.
- **Codex:** `src/presentation/**`, `src/ui/**`, `src/input/**`, `src/audio/**`, visual assets, Phaser adapter, E2E UI tests and design quality.
- **Shared:** repo tooling only by named owner for each change; contract changes require Claude proposal + Codex acknowledgment + owner approval. Claude may take over UI work if explicitly reassigned, under the **same** tests and gates.

## Absolute prohibitions
- Never implement game rules in Phaser sprites or animation callbacks.
- Never use Arcade/Matter/Box2D rigid bodies for the logical puzzle board.
- Never substitute Phaser AE for MIT-licensed standard Phaser.
- Never claim device tests, player tests, 10k seed runs, source-code access, legal review or benchmark results without artifacts.
- Never copy Jewel Sliding branding, mascot, art, audio, screenshots, store copy or source code into our game.
- Never bypass a gate because of deadline, confidence, test flakiness or 'looks good.'
- Never start a subsequent phase before current phase has explicit approval.

## Status at handoff
Research-based **design decisions are specified**, but **no implementation, simulation, browser/device qualification, asset licensing clearance, or public-brand clearance is represented as complete**. Phase 0 must verify toolchain/repo readiness when development is explicitly authorized.
