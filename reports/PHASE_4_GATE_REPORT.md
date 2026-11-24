# PHASE 4 GATE REPORT — Playable Phaser game interface

```
Phase: Gate 4 — Browser playable (spec 07 §Gate 4; owner message "APPROVE GATE 3 AND AUTHORIZE GATE 4")
Agents: Codex GPT-6.1 Sol medium (frontend owner, implementation); Claude Opus 5.5 medium (orchestrator, Playwright setup, independent screenshot and code review)
Date / timezone: 2026-11-24 (UTC; owner's local time UTC+1), ≈12:35 → ≈15:55
Final candidate: b7ac913 (UI) + this report commit, fast-forwarded to main
Contract: @prismline/game-contracts 1.0.0 FROZEN (owner approved Gate 3 at 698a14b) — unchanged in Gate 4
System: Windows 11 Pro, Node v26.3.0, Intel i5-6200U + Intel HD 520 GPU, Playwright 1.65.1 (Chromium headless shell only)
```

**Verdict (agent recommendation): READY FOR OWNER REVIEW.**
- The game is playable in the browser with mouse, touch, tap-only and keyboard-only control.
- Every applicable Playwright test passes, and real screenshots on four viewports were independently reviewed.
- The Opus code review passed after one correction round.
- The final checks pass, with engine determinism intact.
- One check is **BLOCKED**: real-phone testing, as no device was available (D-01).
- **Gate 5 is not started.**

## 1. Preserved decisions
- **Your four selections are unchanged:** the generator, start board and colour cycle are engine code, which was not modified in Gate 4.
  - Neutral package
  - Gaps then bars
  - One fixed board
  - Deterministic five-colour cycle
- **Rules unchanged:** the canonical rules, scoring, gravity, cascades and progression were not touched (`packages/**` is unchanged since `698a14b`).
- **Contract frozen:** contract 1.0.0 is frozen (ADR-0017, CONTRACT, CHANGELOG; `28478c2`).
- **Generator bias:** recorded as playtesting concern **P-01**, with no change to the generator.

## 2. Setup (Claude)
- **Disk:** 4.2 GB free before setup (drive 99% full).
  - Installed `@playwright/test` 1.65.1 and **Chromium headless shell only** (288 MB plus ffmpeg).
  - The 2.4 GB of older Playwright browsers belong to other projects and were not touched.
  - 3.7 GB free now.
- **Font:** `@fontsource-variable/manrope` (OFL; licence shipped in `apps/web/public/licenses/`), as specified in spec 05.
- **`playwright.config.ts`:**
  - Runs the real Vite dev server.
  - Projects: desktop 1280×800; tablet 768×1024 with touch; mobile 360×740 at DPR 3 with touch; small 320×568 at DPR 2 with touch.
  - Artifacts go to the git-ignored `test-results/`.
- **GPU:** Chromium is launched with the machine GPU (`--use-angle=d3d11`). Measured without it, the headless shell renders WebGL in software at 9–19 fps, giving multi-second turns. That measures the test box, not the game.
- **Pipeline check:** a smoke test confirmed a browser launch and a real screenshot of the running app (`5aba16d`).
- **Codex worktree:** `../prismline-g4ui`, branch `codex/gate4-ui`, with `node_modules` shared through a junction to save disk.

## 3. Implemented (Codex, `apps/web`)
| Area | Content |
|---|---|
| Engine adapter (`game/session.ts`) | Wraps `createEngine()`. Busy lock (no double or stale commands); `expectedTurn` from current state. Save after every accepted command (`getStateSnapshot` → localStorage); restore via `restoreRun`, where a corrupt or incompatible save gives a notice and a new run. `?seed=` for testing |
| Board (`game/scene.ts`, `jewels.ts`) | Phaser 4.2.1. 8×10 board with procedural faceted jewels, one rigid shape per bar, five-colour cycle by `styleId`. NEXT ROW strip spanning exactly 8 cells, drawn from `state.nextRow`. Danger tint on the top rows |
| Event playback | Plays the engine transcript in order: snap, grouped fall ticks, clear highlight and dissolve with a gold "+points", shift, insertion, more waves, level, then preview, deadlock or game over. Input is locked during playback. Reconciles to engine state on interruption (pause, hidden tab, restart, resize). Respects reduced motion. Long chains are capped at about 5 s |
| Input | Mouse and touch drag with pointer offset, clamped to engine legal targets, snapping to the nearest legal column, committing once. No-op and cancel send nothing. Vertical drift is tolerated (cancels only beyond 1.5 cells). `touch-action: none` only on the game surface. Tap-to-select with Left, Right, Confirm and Cancel; full keyboard (arrows, Enter, Escape, P); ARIA live announcements |
| HUD (DOM, accessible) | Score (gold), Best (persisted), Level; New game (with confirm); icon Pause. Advance row appears only during an engine-verified deadlock, with the consequence text. The pause overlay offers Resume and Restart with confirm |
| Game over | Compact card: "Top row occupied", final score, best, Try again. The whole frozen board stays visible, and the top-row bars that caused the loss are outlined in coral |
| Layout | Mobile-first column with an 8:10 board and square cells, never clipped. Header, board and NEXT ROW all fit at 320×568. Safe areas respected. DPR-aware canvas |

The UI never computes gameplay. The Opus review verified this: legality comes from `enumerateLegalMoves`, and outcomes, score and level come from engine results and events.

## 4. Independent review (Claude)
| Round | Reviewer | Scope | Result |
|---|---|---|---|
| Screenshots, part 1 | Orchestrator (Opus), own Playwright probe: real mouse and CDP-touch drags, full games on 4 viewports | `06b117b` | Correct engine parity: the teaching move gives 100 points and the inserted row equals the preview. Complete games reached game over with no console errors. **1 major:** the game-over card covered the board (05 B8). Minor: a chevron glyph on every jewel, stats misaligned, "01" level. All fixed in part 2 |
| Screenshots, part 2 | Orchestrator | `9db3d76` | Fixes confirmed. Minor: Pause crowding the header at 320 px; SCORE baseline |
| Code review | Fresh Opus `metaswarm-adversarial-reviewer` | `5aba16d..9db3d76` | **FAIL — G4-F1 major:** a drag cancelled when the pointer left the grid, so on a phone a bottom-row swipe drifting about 20 px down silently lost the move. Verified at `scene.ts:433`. Plus 4 minor and 3 nit |
| Correction | Codex | `836677a` | G4-F1 and all minors fixed; edge-overshoot, drift, wobbly-tap and drawn-preview e2e tests added; 320 px header and baselines fixed |
| Focused re-review | Fresh Opus reviewer | `9db3d76..836677a` | **PASS.** Every item fixed with line evidence; the tests are not circular. Follow-ups: 3 minor and 2 nit (G4-FU) |
| Hardening | Codex | `b7ac913` | Three e2e tests failed under CPU load (all passed serially). Cause: a live-region assertion raced with a late second Enter, plus 60 s timeouts. Fixed with a status-history assertion and 150 s timeouts. Also re-added the `lostpointercapture` backstop |
| Final screenshots | Orchestrator | `b7ac913` | 320×568 header and stats aligned; game over correct. No blocking visual defect |

## 5. Test evidence (final candidate `b7ac913`; logs in `reports/logs/PHASE_4/`)
| Check | Result |
|---|---|
| lint / format:check / typecheck / build | exit 0 (11 / 9 / 24 / 7 s) |
| test:coverage | **25 files, 522 tests passed**; engine and contracts coverage 100% (1011/1011 statements, 530/530 branches, 202/202 functions, 841/841 lines). Includes 17 `apps/web` unit tests (C-21: UI code is not in the coverage gate) |
| test:replay | 15 passed. Engine determinism intact |
| **Playwright** (`npx playwright test`) | **25 passed, 0 failed**, 23 skipped by design (each spec runs on its intended viewports), 7.4 min (`e2e-final.txt`, `e2e-results.json`) |

**Playwright coverage of the 07 Gate 4 list and your list:**
- one complete run to game over by drags (mouse on desktop, touch on mobile), then Try again;
- long drags, edge overshoot clamping to the far legal column, bottom-row vertical drift;
- cancel and no-op (release at start, Escape);
- double submission (exactly one turn);
- input during playback (stale input);
- preview exact match, checked against the drawn display objects after a move;
- reload mid-animation, which restores the resolved engine state;
- game over (reason, score, best, coral cause markers);
- a tap-only sequence on mobile and a keyboard-only sequence on desktop;
- pause (fast-forward, frozen input, resume, restart confirm);
- Advance Row from an injected, valid deadlocked save;
- a corrupt save recovers with a notice;
- four-viewport layout (header, full 8:10 board, full NEXT ROW in view, no horizontal scroll, stats baseline, Pause placement).

Every spec fails on console errors, page errors or failed requests. Only Chromium's "GPU stall due to ReadPixels" screenshot warning is ignored.

**Other runs (not acceptance):**
- My part-2 run: 17/17 passed.
- My correction-round run, under load: 22 passed and 3 failed (timeouts and the race above); all 3 passed on a serial rerun.
- Both runs are logged.

## 6. Screenshots (real app, Chromium with GPU)
`reports/logs/PHASE_4/screenshots/`. Four viewports (desktop, tablet, mobile, small), each with: start, mid-animation, after-clear, tap-selection and game-over. Plus `mobile-360x740-balance.png` (21 files, 1.2 MB). I inspected start, mid-animation, after-clear, tap selection and game over on these viewports myself.

## 7. Measured performance (this laptop, Intel HD 520)
- **Frame rate:** 59–61 fps at idle with the GPU, at desktop and mobile DPR 3. Measured on the part-1 build; rendering has not changed materially since.
- **Teaching turn:** 1.7–2.0 s from release until input unlocks (spec 05 E targets summed: about 1.2 s plus the engine and input overhead).
- **Engine:** about 17 ms mean per turn including generation (Gate 3 measurement).
- **Phones:** **not measured** (D-01 BLOCKED).

## 8. Unresolved and follow-ups
- **D-01:** real small-phone browser test — **BLOCKED** (no device). Emulated touch only; no mobile completion is claimed.
- **G4-FU** (minor/nit, Gate 5 polish):
  - a vertical cancel gives no feedback and cannot be resumed;
  - the resize test lacks a sprite-parity assertion;
  - the focus outline is lost on resize;
  - the deadlock unit test is mocked;
  - clear feedback is lost when a clearing turn deadlocks.
- **C-21:** whether the 100% coverage gate should cover `apps/web` code is your decision.
- **T-03 (tooling):** `jq` is now on PATH. The adapter's `jq` path fails with "Argument list too long" on large runs and returns an empty result JSON. The Codex work and the adapter's auto-commit still complete, and results were taken from the session rollouts and git. No safe fix exists in our wrapper, and the plugin is unchanged.
- **Adapter commits:** the adapter auto-commits as "feat: codex implement (attempt 1)", without our message conventions. Those commits are kept as-is for traceability.
- **Gate 5 scope (not done):** home, tutorial, help, settings, audio, particles, the final art pass and the visual rubric.
- **P-01:** generator bias, a playtesting concern.

## 9. Metrics
| Item | Value |
|---|---|
| Codex implementation runs | part 1: 1,320 s; part 2: 1,692 s; correction: 1,064 s; hardening: 587 s (model time). Tokens in 4.05 M / 7.31 M / 4.80 M / 2.63 M (≈97% cached); out 36 k / 36 k / 16 k / 7 k |
| Codex start-up (invocation to session) | 20–36 s |
| Claude Opus reviews | 193 s (106 k tokens); 241 s (82 k tokens) |
| Final checks | 76 s + Playwright 451 s |

Details are in `.metaswarm/routing-log.jsonl` (6 Gate 4 entries).

## 10. Git
- **Branches:**
  - `claude/gate4-setup`: `28478c2` contract freeze; `5aba16d` Playwright
  - `codex/gate4-ui`: `06b117b`, `f41b30d` (GPU flags, Claude), `9db3d76`, `836677a`, `b7ac913`
  - `claude/gate4-integration`: this report
- Fast-forwarded to `main`. Nothing pushed.

```
Agent recommendation: READY FOR OWNER REVIEW — Gate 4 acceptance met; real-device check BLOCKED (D-01)
Independent review: Claude Opus — screenshots reviewed; code review FAIL → fixed → PASS
Owner gate decision: PENDING
Next phase permission: NO — Gate 5 requires your explicit authorization
```
