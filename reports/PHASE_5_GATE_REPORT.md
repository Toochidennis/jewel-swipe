# PHASE 5 GATE REPORT — Visual rebuild to the reference standard, animation, audio, Turbo, special-block concepts, CR-003 scoring

```
Phase: Gate 5 (owner messages "GATE 5: PREMIUM VISUALS, ADVANCED ANIMATION, TURBO MODE & SPECIAL BLOCK DESIGN" and, after the owner's reference review, "the current game we have built is not accepted … strict and rigid order")
Agents: Codex GPT-6.1 Sol medium (frontend owner; 8 implementation rounds); Claude Opus 5.5 medium (orchestrator, research, reference analysis, CR-003 engine change, independent review); Claude Sonnet 5.5 (research); Claude Opus planner (special-block proposal); fresh Claude Opus reviewers
Dates: 2026-11-24 → 2026-11-25 (UTC; owner local UTC+1)
Final commit: e49e305 (UI) + this report commit, fast-forwarded to main. Nothing pushed.
Contract: @prismline/game-contracts 2.0.0 (CR-003; rules/balance 2.1). Engine physics, generator, start board, colour cycle unchanged.
System: Windows 11, Intel i5-6200U + HD 520 GPU, Chromium headless shell with GPU (ANGLE D3D11), Playwright 1.65.1
```

**Verdict (agent recommendation): READY FOR OWNER EVALUATION.** Every check passed on the final candidate; independent reviews passed; the game is running on localhost for your inspection (see the end). Real-phone testing remains BLOCKED (no device).

## 1. What changed for the player
- **Look (ADR-0018, purple cosmic, original art):** vivid violet cosmic backdrop with soft layered hazy ridges; translucent glass board with a visible thin 8×10 grid and a **red pulsing danger rim**; **gem-cut candy-glass jewels** (chamfered corners, inset faces, glints, saturated edges) in five hues; compact HUD band — home/pause, SCORE, original **crystal level emblem with "Lv. N" and progress bar**, BEST with crown, settings; **slim NEXT strip under the board**; board ≈ 95 % of phone width.
- **Feel (timed against the reference recording):** touch makes the bar glow white with a **full-height column lane** and legal end-stops; gravity ≈ 70 ms per row; a completed row lights up → dims while a light sweeps across → **confetti-style jewel burst** → remaining bars fall and the **new row rises fast**, overlapping the burst; **one glowing score popup per turn**; HUD score counts up. Single-clear turn **0.87–0.97 s** (reference 0.87 s), no-clear 0.45–0.47 s.
- **Events:** cascades with bright **"Combo ×N"** labels and rising pitch; **golden beam sweep + glowing "LEVEL N"** (non-blocking); game over: dim → **"TOP REACHED"** → **stone petrify wave** with coral cause markers, result card, Try again.
- **Speed & accessibility:** Normal / **Turbo** (≈ 1.6× faster) / Reduced Motion, saved separately from the game; tap-only and keyboard play kept; reduced-motion OS preference honoured.
- **Sound:** brighter synthesized effects plus an **original music loop** (our own composition) with its own volume and mute, starting only after a tap, pausing when hidden or paused.
- **Scoring (CR-003):** 8 × rows × waves per turn — +8 for a single row, +32 for a two-wave cascade — matching the reference.
- **Special blocks:** six concepts (Spark, Nova, Beam, Magnet, Echo, Guardian) in an isolated **showcase page** (dev builds; Settings → "Special block concepts"); **not in gameplay**.

## 2. Process (what was done, in order)
1. Research (Sonnet): game feel, verified Phaser 4.2.1 APIs, rendering, assets, audio → `docs/prismline/design/GATE5_VISUAL_RESEARCH_AND_AUDIT.md` (+ before-audit, screenshots `reports/logs/PHASE_5/before/`).
2. Special-block proposal (Opus planner) → `docs/prismline/design/SPECIAL_BLOCKS_PROPOSAL.md` (recommends Spark + Beam first). Not approved; nothing enabled.
3. Codex rounds 1–3: module split, timing tables, Turbo/Reduced, textures, sequencer, audio, showcase; Opus review PASS.
4. **Owner rejected the presentation** and supplied a recording of *Jewel Sliding*. Claude analysed it frame by frame (8–15 fps bursts, HUD reading, audio onsets) and online → `docs/prismline/design/REFERENCE_ANALYSIS_AND_IMPROVEMENT_PLAN.md`; owner decisions recorded in **ADR-0018** (purple cosmic with original art, music, Unity not adopted). A first reading wrongly said the reference rises before clearing; re-examination proved the **same order as our rules**, the owner confirmed no rule change.
5. **CR-003** (owner-approved scoring) implemented by Claude test-first; goldens regenerated with physics proven unchanged; **Codex review PASS** (1 minor doc fix applied); **10,000-seed simulation: 0 failures**, turns/rows/level-ups identical to Gate 3 (`reports/logs/CR003/`).
6. Codex rebuild to the reference standard + correction rounds after Claude's side-by-side reviews (jewel material, horizon, grid, level-up beam, combo/popup), **Opus UI review PASS**, polish round, and a final fix round for 7 matrix failures (stale level-banner test; music readiness — idle-time synthesis starved on busy phones, replaced by a pre-rendered original loop, ready in 185–1,430 ms).

## 3. Test evidence (final candidate e49e305; logs `reports/logs/PHASE_5/`)
| Check | Result |
|---|---|
| lint / format:check / typecheck / build | exit 0 |
| test:coverage | **31 files, 546 tests passed**; engine + contracts 100 % statements (1014/1014), branches (530/530), functions (203/203), lines (844/844) |
| test:replay | 15 passed (deterministic replays incl. save/restore before every step) |
| **Playwright, 6 viewports** (desktop 1280×800, desktop-short 1280×620, tablet 768×1024, mobile 360×740, phone 390×844, small 320×568) | **121 passed, 0 failed**, 53 skipped by design (29.7 min) |
| CR-003 simulation | 10,000 seeds, 0 failures (`reports/logs/CR003/`) |

Browser coverage includes: complete runs by mouse and touch drags, long drags/edge clamping/vertical drift, cancel/no-op, double submission, preview exact match (drawn objects), reload mid-animation, Turbo vs Normal vs engine-computed state equality, reduced motion, pause/resize/hidden-tab during playback, level banner during playback (non-blocking), multi-wave single popup, petrify game over, music only after a gesture with separate volume and stop-on-hidden, showcase on phones and desktop, layout at every viewport, no console errors or failed requests.

Earlier failed runs (kept as evidence, fixed): round-3 matrix 62/65 (showcase link in tap zone, showcase on phones, 320 px gap); pre-fix matrix 114 passed / 7 failed.

## 4. Independent reviews
| Review | Result |
|---|---|
| Opus UI review (Gate 5 rounds 1–2) | PASS; 10 minor/nit fixed in round 3 |
| Opus UI review (rebuild, 33916fe..558fb8c) | PASS; 7 minor + 2 nit fixed in the polish round |
| Codex review of CR-003 | PASS; 1 minor doc fix applied |
| Claude visual reviews | side-by-side with the reference stills and frame-timed bursts after every round (`reports/logs/PHASE_5/after/`, `before/`) |

## 5. Performance (this laptop, GPU)
55–60 fps during play; single-clear turn 0.87–0.97 s, no-clear 0.45–0.47 s, Turbo ≈ 0.6 s; music ready 185–1,430 ms after the first gesture. Software-rendered headless runs are slower and not representative (documented since Gate 4). **Phone performance not measured (no device).**

## 6. Assets and licences
`docs/prismline/ASSET_LICENSES.md`: Manrope (OFL); original music loop (project-owned, rendered from our own synthesizer); all graphics and effects procedural; no downloaded asset packs; the reference recording is analysis-only, never committed or shipped.

## 7. Open items and decisions for later
- **D-01:** real-phone test — BLOCKED (no device).
- **Special blocks:** awaiting your approval of the proposal (recommendation: Spark + Beam first); would need an engine/contract change request.
- **T-03 (tooling):** the metaswarm adapter still returns empty or exit-126 results for large Codex logs (`jq` argument length); results are read from the Codex session logs. Codex work and commits are unaffected.
- Coverage gate still measures engine/contracts only (C-21 decision pending).
- The reference's level thresholds and full scoring rules beyond what the recording shows are unknown; level stays 1 + floor(rows/10).

## 8. Git
`main` fast-forwarded to the Gate 5 branch (UI rounds, CR-003 engine change, docs, simulation evidence) plus this report. Nothing pushed.

```
Agent recommendation: READY FOR OWNER EVALUATION (play it on localhost)
Owner gate decision: PENDING
Next phase permission: NO — Gate 6 requires your explicit authorization
```
