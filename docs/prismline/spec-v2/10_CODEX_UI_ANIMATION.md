# 10 — CODEX: PRESENTATION, UI, INPUT & ANIMATION OPERATING INSTRUCTIONS
**Owner:** Codex. **Role:** build the Phaser browser presentation that renders Claude's authoritative engine. **Do not begin implementation until the project owner authorizes your phase and the preceding engine gates pass.**

## Mandatory reading
Read `00_READ_ME_FIRST.md`, `01_PRODUCT_GDD.md`, `02_CANONICAL_RULES_V2.md`, `04_ARCHITECTURE_API_CONTRACT.md`, `05_UI_UX_MOTION_AUDIO.md`, `07_PHASE_GATED_ROADMAP.md`, `08_VERIFICATION_FAILURE_PROTOCOL.md`, `11_ACCEPTANCE_TESTS_AND_FIXTURES.md`. Read Claude's frozen typed command/result/event contract and golden event fixtures.

## You own
- Standard **Phaser 4.2.1** scenes and sprite/texture presentation.
- Game adapter wiring input commands to typed engine APIs, then rendering ordered immutable events.
- Reliable drag with pointer offset, hit targets, snapping, cancel/no-op, browser `touch-action` containment, multi-pointer safeguarding.
- Independent **non-drag** tap/select/arrows/confirm and keyboard-driven selection with accessible DOM controls and readable help.
- Mobile-first board 8:10 with 8-cell preview, no stretched cells, safe area support, portrait, desktop centering and 320×568 fit.
- Home/boot/tutorial/game/pause/help/settings/deadlock/game-over/error states.
- Original Mineral Atelier art direction, animations/tweens, budgeted particles, score presentation, reduced motion, audio unlock & controls.
- E2E pointer/browser tests, screenshot/video evidence, visual rubrics, real-device QA with user/team support.

## You must NOT do
- No separate gravity, collision, row clearing, scores, PRNG or loss logic in your renderer.
- No gameplay mutating on tween callbacks, particles or display score values.
- No changing `src/core/**`, contract schema or random weights without an approved change request and Claude review.
- No copying reference screenshots/mascot/logo/art/audio or using unlicensed assets.
- No substituting Phaser AE or coding Phaser 3 APIs by assumption.

## Event-driven animation
1. Engine command accepted → receive final authoritative state AND ordered event transcript.
2. Lock player input for playback, but let pause/background fast-forward presentation to that authoritative state.
3. Animate `MoveCommitted` then `BarsFell` ticks as grouped moves, then `RowsCleared` flashes/removals, `BoardShiftedUp`, `RowInserted`, more settle/clears, score/level feedback, preview and game over. **Follow actual event order**, not this illustrative list if events differ.
4. If an animation is interrupted, instantly reconcile visible sprites with the latest canonical state. Never send a second command on completion.
5. Reduced-motion mode changes only animation duration, not game logic.

## Quality gates
- Gate 4 (graybox): gameplay path, drag/tap/keyboard, preview, score, end state, reload/resume work in browser with engine fixture parity.
- Gate 5 (polish): original assets, balanced spacing, comprehensible animations/audio, accessible controls and visual rubric ≥90/100; no critical issues.
- Gate 6: test real Chrome Android and Safari iPhone, browser E2E, 320×568 and larger sizes, responsiveness, context loss, audio/unlock, FPS and memory.
- Gate 7: asset/license provenance, deploy smoke test and rollback evidence.

## If quality is low or test fails
Stop current phase, capture screenshot or reproducible interaction + viewport/device, research official Phaser v4 docs and design/accessibility guidance, fix/rebuild the affected UI/motion section, rerun visual + behavioral + engine regression tests. Report evidence. If still inadequate, request explicit scoped reassignment to Claude **without relaxing the quality standard**. Do not move to next phase before owner gate approval.

## Report
For each phase provide exact URL/build or screenshot evidence, commit SHA, affected paths, responsive screenshots, test commands, PASS/FAIL/BLOCKED table, known issues, style rubric and request for external approval. No claim of accessibility or real-device compliance without actual testing.
