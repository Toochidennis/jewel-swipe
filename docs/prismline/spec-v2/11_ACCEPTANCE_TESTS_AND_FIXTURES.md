# 11 — ACCEPTANCE TESTS, GOLDEN SCENARIOS & TRACEABILITY
Test IDs are mandatory and must be mapped to implementation test files and gate reports. **Expected outcomes here follow v2 rules.** Add exact JSON states/events to repo fixtures during development; do not fabricate 'passed' results now.

## Engine fixtures (Claude, Gates 1–3)
| ID | Scenario | Exact expected result | Gate |
|---|---|---|---|
| GM-01 | Bar `x=2,len=3` at row y=4, targetX=6 | INVALID beyond right boundary (`6+3>8`), state+PRNG unchanged | 1 |
| GM-02 | A bar sweeps across another despite free destination beyond | INVALID: path crossing disallowed | 1 |
| GM-03 | Valid 3-cell-distance slide with all traversed cells empty | One committed turn; X changes exactly once | 1 |
| GM-04 | targetX equals oldX / pointer cancellation | NO_OP, whole state (incl RNG) unchanged | 1 |
| GM-05 | duplicate `expectedTurn` or wrong runId | Rejected without double commit | 1 |
| PHY-01 | 3-cell bar y=4 supported by **one** different bar cell below | No fall (partial support suffices) | 2 |
| PHY-02 | last support removed, footprint below empty | Falls downward until first support or y=9 | 2 |
| PHY-03 | two independent unsupported bars | Both move exactly one row in synchronous tick (canonical ID event order) | 2 |
| PHY-04 | stacked bars, lower bar moves in same tick | Upper bar cannot occupy lower bar's **tick-start** cell; waits next tick | 2 |
| CLR-01 | **CR-001 conservation:** slide normal bar left/right | Occupied count of that row unchanged before gravity; no fabricated instant clear | 2 |
| CLR-02 | **Constructed drop-fill**: y9 A x0 len2, B x2 len2, C x6 len2; y8 D x2 len2; slide B x2→x4 | D loses support, falls to y9 x2–3; 8/8 occupancy; row y9 clears as wave1, base award eventually 100 | 2/3 |
| CLR-03 | Two separate full rows at same stable snapshot | Both removed in one wave; `rowsInWave=2` | 2 |
| CLR-04 | After wave1 gravity settles and fills another row | wave2 recorded; score wave count increments | 2/3 |
| INS-01 | Move accepted with preview `P1` | Exactly one bottom row inserted, geometry/styles match `P1` | 2 |
| INS-02 | After insertion upper bar falls into incoming gap | Gravity first then full-row clear; final board stable | 2 |
| INS-03 | temporary top contact resolves through legal cascade | Survives if final y0 empty | 2 |
| INS-04 | after all clears top row still occupied | GAME_OVER TOP_ROW_OCCUPIED, inspectable final board | 2 |
| INS-05 | no reachable legal moves | Deadlock action offered; after Advance one row inserts; no separate pass points | 2 |
| SC-01 | 1 row on wave1 | +100 | 3 |
| SC-02 | 2 rows on wave1 | +250 | 3 |
| SC-03 | 1 row wave1 and 1 row wave2 | +300 total | 3 |
| SC-04 | 3 rows on wave2 | +700 for that wave | 3 |
| SC-05 | 10 rows cleared in current run | level=2, display only; probabilities unchanged | 3 |
| RNG-01 | 10k distinct reproducible seeds | Every row legal, 1–3 gaps, 1 short bar, no overlaps; report effective frequencies | 3/6 |
| RNG-02 | locked preview remains unchanged when player selects a different legal move | Preview same until actual turn committed | 3 |
| RNG-03 | same runId, seed, rules/balance version and moves; serialize+resume mid-run | Exactly same state, ordered events and score | 3 |
| RNG-04 | rejected no-op and replay across PRNG boundary | PRNG unchanged and later preview deterministic | 3 |
| RNG-05 | candidate fairness algorithm 24/12 caps and 60th percentile index | Deterministic result with documented tie-breaks, no hidden rerolls | 3 |

## Browser/UI tests (Codex Gates 4–6)
| ID | Scenario | Required proof |
|---|---|---|
| UI-01 | Phone 320×568 CSS viewport | Full board, preview, essential HUD/pause/control visible, no clipping |
| UI-02 | Pixel-to-cell drag and snap with finger offset | Legal selected destination, exactly one engine command |
| UI-03 | Interrupted pointer/drag | Preview reset, no command/turn/RNG consumption |
| UI-04 | Drag across blocker / screen boundary | No illegal move or teleport; matched engine legal targets |
| UI-05 | Rapid double-tap / multiple pointers | Max one command per expected turn; state and view agree |
| UI-06 | Complete run using tap/select/arrows/confirm only | Not drag-dependent; all essential controls work |
| UI-07 | Complete run using keyboard only | Focus indicator, direction controls, confirm and cancel; no trapping |
| UI-08 | Trigger row clear + multiple falls | Sprite destinations and removed IDs exactly match ordered engine events |
| UI-09 | Background tab or reload mid-tween | Restore settled authoritative state; no double score or stale sprites |
| UI-10 | Intro tutorial | Explains row clears from gravity (not impossible direct horizontal fill) |
| UI-11 | Audio mute and OS/browser gesture restrictions | No autoplay before gesture; music and SFX separate, persist settings |
| UI-12 | Reduced motion + high contrast | All information remains available and controls functional |
| UI-13 | Low-end real Android and iPhone Safari | Recorded FPS, responsiveness, audio/graphics behavior |
| UI-14 | WebGL context loss/recovery | Accessible recovery and correct resumed visual state or clear error |
| UI-15 | Game over and deadlock | Correct reason, clear action availability, accessible focus |

## Minimum gate test suite and evidence
- **Gate 1:** movement unit and property tests; TS/lint/build.
- **Gate 2:** complete physics golden fixtures, including CLR-02; deterministic event order.
- **Gate 3:** SC/RNG/replay and 10,000-seed integrity outputs.
- **Gate 4:** UI-02–09 and UI-15 desktop/browser automation; responsive screenshot; engine parity.
- **Gate 5:** UI-01, UI-06, UI-07, UI-10–12, design rubric; assets/licenses.
- **Gate 6:** UI-13–14, physical device tests, human usability, performance, fairness data, full regression.
- **Gate 7:** release checks and rollback.

## Regression discipline
Do not change the expected output of a golden fixture to hide a bug. If a design change is approved, archive old fixture with the rule version, add a new versioned fixture and explain the difference. Every bug fix must add a minimal regression test reproducing the original failure before fixing it.
