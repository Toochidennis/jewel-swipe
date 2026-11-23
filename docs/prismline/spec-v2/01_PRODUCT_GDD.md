# 01 — CANONICAL PRODUCT / GAME DESIGN DOCUMENT (GDD) v2.0

**Project:** Prismline (internal working codename).  **Product state:** Authoritative v2 planning specification; no implementation claim.  **First platform:** Web browser.  **Revision:** CR-001 corrects the impossible direct horizontal row completion example.

## Vision & player promise
**A puzzle you can trust.** Make horizontal moves to clear full rows and prevent a rising board from reaching the top. Players should understand what happens, have time to think, and lose because of strategic decisions rather than opaque pressure, accidental controls or surprise ad breaks.

## Target audience and experience
- Casual puzzle players seeking 2–10 minute sessions, plus skilled players who enjoy maximizing a best score.
- Especially mobile-browser users; desktop controls fully supported.
- No reflexes required; no gameplay timer.
- Challenge comes from planning moves, predicting gravity and using the preview.
- Visual tone: calm, premium, legible; short rewarding feedback rather than clutter.

## Essential loop
Inspect board and next row → choose a bar → drag or use alternative directional controls → commit legal horizontal movement → settle unsupported bars through gravity → eliminate resulting complete rows and cascades → insert exactly one previewed row → settle/clear insertion cascades → score and level feedback → evaluate final top-contact → lock next preview → repeat.

If there is no legal horizontal slide anywhere, the game explicitly offers **Advance Row** instead of silently freezing. This action inserts exactly one previewed row, resolves resulting effects and can cause game over.

## Content and systems in v1
1. One Classic Survival run mode.
2. 8×10 board; bars of length 1–4 cells; no color-matching requirement.
3. Deterministic rigid bar support, gravity, row clears, cascades and row insertion.
4. Seeded row generator with fixed next-row preview and candidate fairness checks.
5. Wave-based score, current score, high score and a separate 'rows cleared' level meter.
6. Mouse/touch dragging; tap-select and left/right actions; keyboard alternative.
7. First-run interactive tutorial and persistent rules/help.
8. Home, gameplay, pause, settings, rules/tutorial, game-over, recoverable loading/error states.
9. Original jewel art and restrained audiovisual feedback with reduced-motion option.
10. Save/resume at settled turn boundaries; versioned local data.
11. HTTPS static website; initial build can play offline only after assets are cached by an optional PWA implementation (offline guarantee requires validation).

## Explicit exclusions from v1
- No clones of Jewel Sliding's characters, name, space backdrop, icons, artwork, music or copy.
- No frozen/fire/locked/splitting special blocks, power-ups or rewarded revive.
- No extra row multipliers, hidden pressure timer or moving hazards.
- No daily challenge, multiplayer, leaderboards, cloud account, shop, ads, paid items or backend.
- No separate Relaxed/Expert modes in first release; these may be researched and implemented after baseline stability.
- No predetermined publication date or commercial claim of frame rate before testing.

## Player instruction (player-facing)
"Slide bars left or right to change which bars are supported. Unsupported bars fall; if falling bars fill a complete row, that row clears. After each turn, the exact previewed row enters from below. Keep the top row clear. There is no timer."

For deadlocks: "No blocks can slide. Advance the previewed row to continue—this may end your run."

## Progression
The score rewards clearing. Total eliminated rows advance a level meter every ten rows. In v1, level is **prestige only** and does not alter row quantity, randomness or speed mid-run. Best score is persisted locally; current run score is reset on new game.

## Success criteria (product)
- Unambiguous, explainable row clears, gravity and game-over decisions.
- No loss of data when a tab is backgrounded between settled turns.
- No surprise extra rows or misleading next-row previews.
- Player can finish a full session with mouse, touch, or non-drag controls.
- New player learns the 5 key rules via a short tutorial.
- Stable performance on the defined test matrix, not just a desktop development machine.

## Release framing
Start with a direct URL on HTTPS static hosting. Add PWA offline installability if supported by QA; consider app wrappers and portals only after real-device performance review. Public title is subject to distinctiveness, domain and trademark checks.
