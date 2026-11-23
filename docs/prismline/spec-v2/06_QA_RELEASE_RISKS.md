# 06 — QA, PERFORMANCE, RELEASE GATES & RISKS v2.0

**Planning only.** No tests, browser benchmarks, player trials or licensing clearance have been run in this document.

## A. Verification strategy
1. **Pure engine unit tests:** movement legality, collisions, support, synchronous gravity ticks, gravity-produced clears, multi-row waves, insertion and top loss, deadlock and pass, scoring and progression.
2. **Property-based tests:** generate thousands of valid board states and commands; verify no overlaps, valid coordinates, deterministic repeatability, preserved piece IDs, stable gravity, one previewed row per turn, no-op immutability.
3. **Golden deterministic replays:** for at least a dozen important cases save seed + initial state + commands + ordered event transcript + resulting state and check exact match after subsequent refactors.
4. **Browser E2E:** real pointer dragging, edge positions, long-distance drags, double touch, tap alternative, keyboard controls, pause/restart, preview and displayed score, reload/resume.
5. **Real devices:** Safari and Chrome actual phones, not Playwright emulation alone.
6. **Manual readability/usability tests:** new-player explanation, clarity of losses, reduced motion, no-color alternative, small-screen navigation.
7. **Release reproducibility:** frozen lockfile, staging build, asset versions, HTTPS and rollback.

## B. Required device/browser matrix
| Priority | Device / viewport | Focus |
|---|---|---|
| P0 | Android Chrome at ~320×568 CSS px | 1-cell hit target, board fit, touch slop, no page scroll |
| P0 | Android Chrome at ~360×800 | common phone, portrait safe-area, input latency |
| P0 | iPhone Safari at representative small/medium size | WebGL, pointer cancellation, audio, browser chrome |
| P0 | Desktop Chrome / Edge | mouse, keyboard, responsive scaling |
| P1 | Android Chrome ~412×915 | high-DPI scaling and effects |
| P1 | Firefox desktop | input/render compatibility |
| P1 | Safari desktop / Playwright WebKit | viewport and audio behavior |
| P1 | Low-end Android device | 30/60fps fallback, context loss, memory pressure |
| P1 | Offline / throttled network | retry, saved session, asset cache |

Where relevant, real iPhone Safari must be tested on an iPhone; desktop WebKit automation is not a complete substitute.

## C. Performance targets — to validate, not promise
- Smooth **60 FPS target** on representative current midrange phones; consistent **≥30 FPS acceptable fallback** on supported lower-end phones.
- Initial compressed download **target ≤3 MB** for essential sprites, scripts and sounds, excluding optional later assets. Reduce before shipping if cold 4G performance is poor.
- First playable **target ≤4 seconds on a representative throttled 4G profile** with published test method and cold-cache measurement.
- Input visibly acknowledges a selection immediately; no >1 frame unexplained pause when pressing an action during ready state on target hardware.
- 30-minute repeated-session stress test without unbounded memory increase, state desync, audio overlap, or WebGL crash.
- Capture renderer FPS, long-task duration, boot transfer size, first interactive time, worst cascade duration, memory signals, and WebGL restore behavior.

## D. Release-blocking correctness failures
- Any overlapping logical pieces, illegal coordinate, nondeterministic seeded replay or unsupported floating piece after settled gravity.
- Any mismatch between the next-row preview and inserted bars.
- A second row inserted without a second valid turn.
- Player loses before eligible clears finish.
- Player cannot move a bar to a legal destination because drag tracking runs out of screen space, without a working alternate control.
- Duplicate commit from double tap / animation callback.
- Save/resume corrupts the board or best score.
- Critical part of board/previews/buttons clipped on small supported screens.
- Missing keyboard/non-drag controls or unreadable focus state.

## E. Seeded QA suite requirements
- Test at least 10,000 PRNG seeds for row grammar and no-overlap integrity (not yet run).
- Capture board states producing partial support, stacked supported bars, two simultaneous full rows, long cascade, exact top-contact-then-clear, true deadlock, multiple deadlock advances, and stale expected turn.
- Compare random vs immediate-greedy vs bounded-lookahead policies; gather run length and unfair-feeling outliers.
- Inspect stable scores after all animation rather than intermediate count-up numbers.

## F. Save, privacy and offline policy
- Persist only user-selected preferences, high score and optional local in-progress session. No accounts or personally identifying analytics in v1.
- Explain that clearing site/browser data may delete local progress; optional manual data reset must be confirmed.
- Run snapshots are versioned and captured only at settled logical turns. Backwards-incompatible data must fail safely, not silently map bar coordinates incorrectly.
- No personal data submitted to any server in initial product; any future analytics/account/ad integration requires privacy and legal review relevant to audience and jurisdiction.
- Static HTTPS host. Consider a PWA after baseline usability; test service-worker caching, updates, broken offline asset recovery and correct version rollbacks.

## G. IP and asset release gate
- Select a distinctive public title and conduct trademark/domain checks before public launch. Working project codename is not commercially cleared.
- Original jewels, music, icons, backgrounds, typography treatment, copy and any mascots. Don't copy original game's distinctive art or UI screenshot as an asset.
- Maintain credits/license manifest for every third-party font, icon, sprite, sound, software and texture. Distribution terms require explicit review.
- Generic rules of a game can be studied and used, but specific expressions and branding remain subject to applicable intellectual-property laws.

## H. Production risks
| Risk | Likelihood/impact assessment | Mitigation |
|---|---|---|
| Exact original rules unknowable | High certainty / low if original choices are documented | Separate evidence and our rules, no false cloning claims |
| Fair generator unintentionally frustrating | Medium / high | simulation across policies and human play sessions |
| Long cascades cause rendering mismatch | Medium / high | immutable event transcript, skip/fast-forward to canonical state |
| Phaser 4 differs from older 3.x snippets | Medium / medium | pin version, test APIs against v4 docs |
| Canvas inaccessible to screen readers | High without design work / high | DOM alternate controls and board descriptions, assistive tech QA |
| Mobile Safari audio/WebGL interruptions | Medium / medium | actual iOS testing, resume/context-loss procedures |
| Agent merge conflicts | Medium / high | strict module ownership, contract version, feature branches/reviews |
| Public name/asset IP issue | Unknown / high | trademark and license clearance before launch |
| PWA stale assets cause mismatched bundles | Medium / medium | cache versioning, update strategy and rollback tests |

## I. Authoritative milestone and gate mapping
This document defines QA requirements, NOT phase numbering. **The ONLY authoritative phase numbers and entry/exit conditions are Gate 0–7 in `07_PHASE_GATED_ROADMAP.md`.**

- Gate 0: repository, dependencies, contracts and CI readiness.
- Gate 1: pure board/model and legal moves.
- Gate 2: gravity, clears, insertion, deadlock and loss.
- Gate 3: scoring, generation, save/replay and simulation.
- Gate 4: integrated browser graybox.
- Gate 5: polished original UI, motion, sound and tutorials.
- Gate 6: beta, actual mobile-device and fairness/performance validation.
- Gate 7: brand/legal/privacy/deployment review, smoke test and rollback.

**Do not claim that a planned or locally green requirement has passed an unperformed downstream gate.**
