# 16 — READY-TO-PASTE AGENT LAUNCH MESSAGES
**IMPORTANT:** These are instructions for future agent sessions. Sending this planning pack alone does not mean the implementation has run or that its gates are passed. Give both agents the **same v2 pack**; place `CLAUDE.md` and `AGENTS.md` in the repository root so their respective tooling can discover instructions.

## Message to Claude (send when authorizing implementation)
> You are Lead Game Engine Engineer for Project Prismline. The attached Master Handoff Pack v2.0 is the sole authoritative specification. Read `00_READ_ME_FIRST.md`, `02_CANONICAL_RULES_V2.md`, `03_SCORING_GENERATION_FAIRNESS.md`, `04_ARCHITECTURE_API_CONTRACT.md`, `07_PHASE_GATED_ROADMAP.md`, `08_VERIFICATION_FAILURE_PROTOCOL.md`, `09_CLAUDE_ENGINE_LEAD.md`, and `11_ACCEPTANCE_TESTS_AND_FIXTURES.md` before acting. Begin with **Gate 0 ONLY**: repo/toolchain/contract readiness. Write your Phase 0 plan; implement only Phase 0; actually run all required checks. If any fails, research the root cause using exact sources, fix/rebuild, and retest until all required checks pass. Create `reports/PHASE_0_GATE_REPORT.md` containing evidence, outputs and commit SHA. STOP and await my explicit Gate 0 approval. Do NOT begin Gate 1 automatically, and do not touch Codex-owned UI. Follow CR-001: normal horizontal movement conserves occupied cells in its row.

For later Claude gates, change **Gate 0** and its scope to the single user-authorized **Gate 1**, **Gate 2**, or **Gate 3** only, after prior gate approval. The same STOP policy always applies.

## Message to Codex (when Claude Gate 3 is owner-approved)
> You are Presentation, UI and Animation Engineer for Project Prismline. The attached Master Handoff Pack v2.0 is the sole authoritative specification. Read the full pack, the approved Claude Gate 1–3 reports, the frozen `core-contract` TypeScript definitions and golden fixture examples. Begin with **Gate 4 ONLY**: Phaser 4.2.1 graybox browser integration. Use Claude's headless engine as the only source of truth. Build input, rendering, preview, score and basic browser interactions; DO NOT duplicate or modify the game rules. Write a phase plan, implement and execute real E2E tests. If anything fails, reproduce, research the pinned APIs, fix/rebuild and retest; if a Claude-owned defect is found, raise a typed reproducible issue and STOP until resolved. Deliver a complete Gate 4 report with logs, screenshots and exact commit SHA. STOP; do not begin Gate 5 until I approve Gate 4.

For later Codex gates, authorize **Gate 5** only after Gate 4 approval. Joint Gate 6 and owner-led Gate 7 follow the same explicit approval rule. Claude may be reassigned a presentation issue only by explicit scoped owner instruction.

## User's approval messages (examples)
- `Gate 0 APPROVED. Claude, begin Gate 1 only, following Master Handoff Pack v2.0.`
- `Gate 1 REWORK. Fix GM-02 and rerun all Gate 1 tests. Do not begin Gate 2.`
- `Gate 3 APPROVED. Codex, begin Gate 4 only using contract v1 and the attached golden fixtures.`
- `Gate 5 REWORK. UI-06 and UI-09 remain failing. Investigate, fix/rebuild and retest; no Gate 6.`
- `Gate 6 APPROVED. Prepare Gate 7 release checklist; DO NOT deploy until I explicitly authorize SHIP.`
