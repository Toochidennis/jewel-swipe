# Gate 5 addendum — CR-004 special blocks (engine and UI)

- **Date:** 2026-11-30.
- **Responsible agents:** Claude (orchestrator, engine, and UI from round g5r15 on, per ADR-0022), with fresh Opus adversarial reviewers.
- **Commits:**
  - engine and records: `claude/cr004-specials` @ `6be9ad5`
  - UI: `codex/gate5-visuals` @ `047021b` (it includes the engine)
- **Environment:** Windows 11, Node, Chromium (Playwright), Vite 8, Phaser 4.2.1.
- **Scope:** ten special blocks (ADR-0019), fast unlocks and permanent progression (ADR-0020), WU9 tuning (ADR-0021, ADR-0023), balance '2.2' signed off (ADR-0024), and the UI/VFX for every type up to round g5r15.

## Evidence
| Check | Result |
|---|---|
| Engine and contract: `npm run test:coverage` | 996 tests pass (main checkout), 100 % lines, branches, functions and statements. The implementer's run on the UI branch: 1037 tests. |
| Typecheck, lint, format, build | clean / OK |
| Golden replays (CR-004 §11.3 + amendments) | 22 CR-004 goldens, including `drill-bore-up`, `beam-fallback` and `drill-fallback`. Existing physics unchanged. |
| WU9 simulation (`reports/CR004_WU9_REPORT.md`) | All §11.4 targets pass. 0 validity failures. Owner sign-off: ADR-0024. |
| Engine review (ADR-0023, `b454161`) | Opus adversarial reviewer: PASS, 0 blockers |
| UI unit tests (`npx vitest run apps/web`) | 84/84 pass |
| Playwright `specials.spec.ts`, desktop and phone, Chromium, 1 worker | Per-kind replays incl. the 3 directional/fallback goldens: pass. NEXT glyphs, reduced motion and Player Level: pass. |
| UI review g5r15 (`047021b`) | Opus adversarial reviewer, including strips `test-results/screenshots/{desktop,phone}-glass-special-*-frames.png`: PASS, 0 blockers |
| **B9 live fps ≥ 55** (`special-performance.spec.ts`) | **NOT CERTIFIABLE on this machine.** Run-to-run noise is large: comet, whose code is unchanged, measured 60.0 and then 45.2. Spark and surge are under 55 in every run, including the baseline without g5r15. The reviewer found no per-frame cost regression. Moved to Gate 6, real devices. |

## Remaining risks and follow-ups
1. B9: measure on real devices or an idle CI. Consider gating on p95 frame time instead of the mean.
2. No 320×568 evidence yet for the compact encounter card or the new effects (code-reviewed only).
3. The Drill bore-up reads small at phone size (a one-cell travel in the golden).
4. Validator: tie `targetBarIds` to `[fallback]`. Oracle: check `area.fallback`. UI: resolve `area.fallback` rather than `targets[0]`.
5. Gate 6 items unchanged: real devices, human sessions, assistive technology.

## Round g5r16 — owner rework G5-O1 (2026-12-02)
The owner rejected the look: the blocks did not read as smooth glass, and the specials and their animations did not look special. The owner said to use the Jewel Sliding recording as the target.

| Change | Commit |
|---|---|
| Jewel glass rebuilt against the recording: lit mitred bevels, a face that glows from inside, soft curved reflections, a table cut on squares, one continuous body | `81e0d43` |
| Specials become a faceted stone in their type's colour, set in a gold bezel, with an aura, an idle glint and an ignition flare | `81e0d43` |
| A physical effect layer for each special (debris, light columns, embers, coins, arcs, spectrum, motes, shield bloom); fire-and-forget, so turn timing is unchanged | `499d44f` |
| SCREEN blending for the effect layers (ADD darkened sprite bounds on the transparent canvas) | `499d44f` |
| Review fixes: effect timers cancelled on clear; glints tracked and removed on interrupt; one-cell Bounty stacked; no shimmer during a turn, a selection or a drag | `c88490a`, `19203af` |

**Evidence:**
- web unit tests 96/96; lint, typecheck, format and build clean.
- Playwright `specials`, `glass`, `reduced-motion` and `gameplay` specs, phone and desktop: 61 passed, 0 failed. Single clear took 1003 ms on phone and 1007 ms on desktop.
- Before/after: `reports/logs/PHASE_5/g5r16/before-after.png` (UI worktree).
- Opus adversarial review: FAIL with 2 lifecycle blockers, then PASS on the focused re-review.

**Open minors:**
- The NEXT-strip Bounty stone sits close to the NEXT label.
- The grid shows through the board less than before.
- No 320×568 captures of the new look yet.

## Round g5r17 — owner feedback (2026-12-02, second pass)
The owner reviewed g5r16 on localhost: "not bad, but still not there". The jewels still looked poor and should be pure and glassy, with no cube-like marks; the owner asked for the recording to be examined closely. Special animations should show across the whole board.

| Change | Commit |
|---|---|
| Jewel cut rebuilt from close-up reference frames: bright outer lip, dark outline, solid bevels in a hue-shifted rim colour, corner mitre facets (white top-left), an octagonal pane of pure colour glowing at its centre, soft light planes. The square table cut is removed. | `e41057a` |
| Board-wide answer to every special: a coloured flash, a glowing board edge, a wave front in the special's own direction, and a glint on each jewel as the front reaches it; chained specials are softer | `e41057a` |
| Fix: the ignition flare and the board wave looked up the activated bar's sprite, which `RowsCleared` has already removed, so neither ever played. They now use the replayed position. | `e41057a` |
| Review follow-ups: soft-edged light planes, one flash per wave batch, glint timing matched to the eased front, drawn clocks cleared on interrupt | follow-up commit |

**Evidence:**
- web unit tests 99/99.
- e2e (`specials`, `glass`, `reduced-motion` and `gameplay` specs, phone and desktop) on `e41057a`: 61/61 passed. Single clear took 1021 ms on phone and 988 ms on desktop.
- Opus adversarial review: PASS with no blockers. Its 4 minors are fixed in the follow-up commit.
- Research inputs:
  - Match-3 special-candy conventions: board-wide row, column and colour clears.
  - Game-feel literature: screen flash, shockwave, particles. Hit-stop was rejected because it would lengthen turns.

**Owner verdict on g5r17:** REWORK (2026-12-03): jewels still had sharp edges; special animations lacked a distinct, fun feature.

## Round g5r18 (`f8862e2`)

| Change | Commit |
|---|---|
| Jewel glass rebuilt as smooth, polished glass: rounded body, face blurred into the rim (shadow-based blur, works without `ctx.filter`), top gloss, soft sheen, one sparkle; no facet or mitre lines | `f8862e2` |
| Every special shouts its name in its colour (chained specials join one callout, e.g. "NOVA + COMET!") and jolts the board | `f8862e2` |
| Cleared jewels break into crops of their own glass that spin and fall | `f8862e2` |
| Short vibration on phones when a special fires (skipped for reduced motion) | `f8862e2` |

**Evidence:**
- web unit tests 101/101.
- e2e desktop: the jewel-material test and the nova, comet and prism replays, 4/4 passed. The frames show the callout, the board-wide front and the shatter.
- On merged `main` (`f5c1412`): lint, typecheck, coverage gate (1054 tests) and build all passed. The only `format:check` warnings are in untracked simulation logs.
- Opus adversarial review: PASS, no blockers.
- Follow-ups:
  - Callouts can overlap in long cascades.
  - A later wave's light jolt can cut a Nova's jolt short.
  - There is no separate vibration toggle.
  - Shatter load in large cascades should be watched on low-end phones during Gate 6.

**Owner decision (2026-12-03):** merge to main. `claude/cr004-specials` was fast-forwarded and `codex/gate5-visuals` merged as `f5c1412`. Gate 6 (real devices, playtests) needs the owner's go-ahead.

## Rounds g5r19–g5r20 (2026-12-03, on `main`)

**g5r19 (`c70b1af`):** the owner rejected g5r18 ("jewels are very bad now… those animations are not acceptable, they were better before").
- The g5r17 cut is restored and refined against the recording.
- The name callouts and the glass shatter are removed.
- Phone vibration is kept, behind a Settings toggle.
- Opus review: PASS.

**g5r20 (`12c844d`):** owner feedback covered four things: a line around the jewels, blurred colours, score overflow (with a layout audit), and the game-over card placement.
- Jewels:
  - The bright outer lip is removed, and the jewel face is clean with one crisp reflection.
  - The colour palette is lighter.
  - Jewel textures are baked 1:1 with the screen, with `roundPixels`. Effect textures stay at a fixed density.
- The grid lines are removed.
- Scores:
  - Shown in full below 1M and in compact form above.
  - Shrunk to fit their box, and refitted on resize.
- Layout fixes: the level caption no longer sits on the progress bar, the NEXT tag has a dark chip behind it, and the unlock notice is compact.
- The game-over card is now centred over the dimmed board, with a NEW BEST badge (shown only when the record is beaten, not tied) and a Play again button.

**Evidence:**
- Opus review r1: FAIL. Blocker: effect textures shrank with the exact density. Fixed, then r2: PASS.
- Web unit tests: 101/101. Lint and typecheck: clean.
- e2e on phone and desktop (glass, visuals, gameplay, polish): 36 passed, 10 skipped.
- Layout audit at 320, 390, 768 and 1366 px wide: no horizontal overflow.

**Follow-ups:**
- The showcase bakes at devicePixelRatio (dev-only page).
- The old below-board game-over CSS is now dead and should be removed.
