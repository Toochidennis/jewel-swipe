# 05 — UX, ORIGINAL VISUAL DESIGN, MOTION & SOUND v2.0

**Creative direction:** 'Mineral Atelier' (internal visual design concept, not a commercial brand). Premium geometric jewel aesthetics. Strong readable puzzle, minimal decoration, restrained effects, zero dependence on the original game's purple cosmic UI or astronaut identity.

## A. Design system (baseline)
| Role | Color | Application |
|---|---|---|
| Background | `#0C1620` | Main app canvas surround |
| Header/surface | `#132633` | Panels, modals, top bar |
| Grid empty cells | `#1B303C` | Clearly distinguished board |
| Active aqua | `#43D4D0` | Selected jewel, focus, primary button |
| Reward gold | `#FFC66D` | Score and celebratory marks |
| Danger coral | `#FF7185` | High-stack warning and game over |
| Main text | `#F2F8F7` | Labels/numerals |
| Secondary text | `#9FB6C0` | Details/help |

Jewels use original geometric facets and a restrained range of coral, turquoise, amber, blue and violet, with consistent edge treatment. Colors identify *appearance* only, not clearing logic. Use strong outline, symbol or pattern for states. Avoid sparkling layers, fake 3D overdraw and high-frequency screen shake.

Typography: **Manrope** as our self-hosted first-choice sans-serif (Google Fonts directory lists it under SIL OFL 1.1); retain the required license notice and test digit legibility. Font files and notices must be obtained from a trusted source before implementation. On mobile, score approx. 24–32 CSS px when space allows; primary body labels 14–16px; secondary metadata rarely below 12px; check on small phones. Layout is spacing-led and minimal.

## B. Screen inventory — first release
1. **Boot / Error:** logo/codename replaced before public launch; meaningful loading state and retry/graphics unavailable message.
2. **Home:** Play/Resume, Best, How to Play, Settings.
3. **Interactive Tutorial:** a short guided sequence covering horizontal slide, support removal/gravity, full-row clear, incoming preview and ceiling. Skip/Replay available.
4. **Classic Game:** compact HUD (score/best/level), central grid, locked NEXT ROW preview below board, Pause, subtle danger state, selected-block navigation aids.
5. **Pause overlay:** Resume, Restart (confirmation), Home, audio settings; freeze gameplay and effects.
6. **Rules/Help:** readable rules and illustrative examples; explains what counts as a turn and what Advance Row does.
7. **Settings:** music/SFX independently adjustable, motion preference, high-contrast option, input method preference, replay tutorial. Preferences persist.
8. **Game Over:** loss reason 'Top row occupied', final score, best, Try Again, Home; frozen board remains inspectable.
9. **Deadlock overlay/in-board prompt:** 'No blocks can slide. Advance the next row to continue.' Only appear when true.

No mandatory advertisements, daily map, account, leaderboards, power-up store, mascot collection or end-of-run commercial interruption in v1.

## C. Layout geometry & responsive rules
- Logical board ratio **8:10**; never stretch grid cell aspect or clip rows to fit.
- Board takes primary visual area; header and next-row preview must both remain visible on a 320×568 CSS px test viewport.
- Mobile spacing guideline: 12–16px outer margin; board width = min(width budget, height-constrained budget), center horizontally. Example 360px phone with 16px gutters has 328px board width; each square cell ~41px and grid ~410px tall.
- Use CSS safe-area insets for camera notches and system navigation.
- Desktop: centered portrait play column with optional side instructions; do not enlarge board beyond legible comfortable reach.
- NEXT ROW strip is outside board, labeled and spans exactly 8 logical cells; drawing must match actual nextRow positions and lengths.
- HUD does not shift under animation; score counts animate in place.

## D. Interaction model
- **Drag:** pointer down captures selected bar and initial pointer-to-block offset; visually preview clamped legal positions. Release snaps to a legal integer destination, commits at most once; no-op/cancel restores sprite and changes no state.
- **Tap alternative:** tap a bar to select, use visible left/right step arrows to adjust a preview coordinate, then Confirm to commit. Cancel closes selection. This achieves movement without drag.
- **Keyboard:** Tab-focus controls, arrow/select navigation, Enter to confirm, Escape to cancel. Provide visible focus and screen-reader labels in DOM accessible controls; canvas-only pixels are insufficient for screen readers.
- **Advance Row:** accessible button only during verified deadlock, with explicit consequence preview.
- Do not let vertical browser scrolling accidentally consume a horizontal drag on active board; apply `touch-action` deliberately to game surface, not to the whole website.
- All settings, menus and game over must remain keyboard reachable.

## E. Movement/animation targets (subject to device and perception testing)
| Event | Normal target | Reduced-motion alternative |
|---|---:|---|
| Select highlight | 80ms | Static focus outline |
| Horizontal release snap | 130ms | 0–40ms |
| One-cell gravity tick/combined fall | 150–220ms | 30–70ms |
| Landing rebound | 80ms | None |
| Row-clear highlight + dissolve | 90ms + 170ms | Single quick fade |
| Score pop | 300ms | Stable text update |
| Combo callout | 350ms | Brief small text |
| New row entry | 200ms | 50ms or immediate |
| Level achieved | 400ms | Static badge |
| Game over overlay | 400ms | Immediate transition |

- Events are causal: show the movement, then show which row cleared, then gravity, then insertion; never animate a contradictory board.
- Temporarily lock gestures during logical resolution playback. Do not make extremely long chains force the player to watch minutes of animation; a speed-up/skip path should settle graphics to the authoritative state.
- Typical clear: small shard particles, short amber score, single sound. Larger combos may have more particles, but keep scores and next row unobscured.
- Provide effects-reduced and reduced-motion settings; respect OS motion preference by default.

## F. Audio design
- Background: calm loop with low fatigue and separate mute slider.
- SFX: selection, move/snap, land, single-row clear, cascade step, new row, achievement, warning, game over.
- Browser audio starts only after a real user gesture. Never play an unrequested loud sound on load or after tab restore.
- Settings persist; pause/background audio suspends and resumes according to preferences. No unlicensed sampled sounds or copyrighted music.

## G. Accessibility requirements
- Alternate single-pointer non-drag operation is mandatory (WCAG 2.2 SC 2.5.7).
- Aim for 44×44 CSS px menu targets where practical; WCAG 2.2 AA minimum has specific requirements/exceptions, not a universal 44px mandate.
- High color contrast and alternate non-color distinctions for status.
- Visible keyboard focus, understandable error and game-over messages.
- Reduced motion, no essential flashing animation, separate volume controls.
- Screen-reader-friendly DOM representations for menu controls and a navigable text alternative to a selected bar/move; accessibility must be tested with real users/assistive technology, not assumed from static color numbers.

## H. Codex quality rubric (future work)
- Gameplay legibility 25 points.
- Layout consistency and responsive design 20.
- Touch/keyboard accessibility and precision 20.
- Animation clarity and reduced-motion consistency 15.
- Frame rate and no rendering defects 10.
- Originality, coherent art direction and polish 10.

Production acceptance target: score ≥90/100 **and** no critical accessibility/gameplay correctness issue. Claude fallback for unsatisfactory visuals is allowed, but not a reason to bypass contract tests.
