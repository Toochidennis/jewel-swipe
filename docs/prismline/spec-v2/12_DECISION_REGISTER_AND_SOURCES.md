# 12 — DECISION REGISTER, UNKNOWNS & SOURCES v2.0

**23 November 2026; v2 supersedes v1 for implementation.**  
**Decision notation:** `LOCKED` = decided for design baseline; `TUNE` = starting numeric values to test; `RELEASE GATE` = not yet proven/cleared; `REFERENCE UNKNOWN` = proprietary fact not evidenced and not needed for our original design.

## A. Decision register
| ID | Area | Decision | Type | Rationale |
|---|---|---|---|---|
| D001 | Game goal | Strategic horizontal-bar survival puzzle | LOCKED | proven core concept and no reflex demand |
| D002 | Board | 8 columns × 10 rows, y0 at top | LOCKED | observed reference dimension and readable mobile layout |
| D003 | Bar model | indivisible 1-row bars length 1–4 | LOCKED | simple consistent state model |
| D004 | Player movement | horizontal, continuous clear path, one commit/turn | LOCKED | intuitive, no tunneling |
| D005 | Invalid/no-op | zero turn/score/RNG change | LOCKED | precision and fairness |
| D006 | Gravity | rigid bar, one support cell holds, synchronous discrete ticks | LOCKED | deterministic and explainable |
| D007 | Row clears | gravity FIRST after horizontal slide; only gravity/insertion can normally create new full rows (CR-001) | LOCKED | correct occupied-cell conservation |
| D008 | Cascades | settle gravity; detect all full rows; clear as wave; repeat settle/clear until stable | LOCKED | coherent, deterministic chain gameplay |
| D009 | Row entry | exactly one, immutable preview, per committed turn | LOCKED | strategy without surprise penalties |
| D010 | Post-entry settling/clears | settle gravity first, clear cascades prior to final loss | LOCKED | new row gaps may be filled by falling bars |
| D011 | Game over | final stable top row occupied | LOCKED | easy to explain |
| D012 | Deadlock | deliberate Advance Row action only when no legal slides | LOCKED | no soft-lock or secret shuffle |
| D013 | Score | 100 * rows * min(wave,5) + 50 * (rows-1), per wave | LOCKED / TUNE values | transparent positive feedback |
| D014 | Level | 1 + floor(totalClearedRows/10), cosmetic only | LOCKED / TUNE threshold | achievement without secret difficulty |
| D015 | Row gaps | 1:15%, 2:55%, 3:30% empty cells | TUNE | initial reasonable row composition |
| D016 | Bar weights | len1:35%, len2:35%, len3:20%, len4:10% | TUNE | preserves smaller-piece availability |
| D017 | Generator | seeded 24-candidate, up to 12 simulated moves each, deterministic 60th-percentile survivor selection | LOCKED / TUNE cap | consistent previews and reproducible QA |
| D018 | Modes | one Classic Survival in first release | LOCKED | avoid overbuilding |
| D019 | Powers | no fire/frozen/locked/splitter in first release | LOCKED | no unverified mechanics required |
| D020 | Hints | none during normal first-release play; no auto tips | LOCKED | respects independent strategic thought |
| D021 | Undo | no scored Classic undo | LOCKED | score comparability |
| D022 | Tech | Phaser 4.2.1 + TS strict + Vite | LOCKED (target) | strong browser-first 2D fit |
| D023 | Physics SDK | no Rigidbody/Matter/Arcade for board | LOCKED | discrete simulation sufficient |
| D024 | Motion/audio | Phaser Tweens/particles/sound; reduced motion | LOCKED | fewer runtime dependencies |
| D025 | UI theme | Mineral Atelier original graphite/teal/gold baseline | LOCKED (concept) | differentiates from reference |
| D026 | Input | drag + tap-select arrows + keyboard | LOCKED | accessibility/precision |
| D027 | Screens | boot, home, tutorial, game, pause, help, settings, over, deadlock | LOCKED | complete player flow |
| D028 | Persistence | local best/settings/run snapshot, no account | LOCKED | offline-first simple scope |
| D029 | Ads | none in initial version | LOCKED | uninterrupted play |
| D030 | Launch | HTTPS static web, optional PWA validation | LOCKED / RELEASE GATE | simple web distribution |
| D031 | Branding | Project Prismline temporary internal codename | RELEASE GATE | name/trademark work still required |
| D032 | Typeface | Manrope, self-hosted with SIL OFL license notice | LOCKED / RELEASE GATE | modern readable geometric type; check files and attribution before release |
| D034 | Phaser product | standard open-source Phaser 4.2.1, NOT Phaser AE | LOCKED | different product/license; avoids agent mismatch |
| D035 | Agent division | Claude pure engine; Codex Phaser visuals; ChatGPT spec | LOCKED | prevents duplicated logic |
| D033 | Release budgets | target 60fps, fallback 30, <=3MB essential transfer, <=4s first playable on measured 4G | TUNE / RELEASE GATE | not yet benchmarked |

## B. Known unknowns in the reference (not blocked decisions)
- Exact scoring algorithm, +8/+32 multiplier causes, thresholds for original level-up.
- Exact rule when a partially supported long bar drops in every version.
- Whether the original has multiple row-spawns under special combos and the hidden triggers.
- Original row-clear/gravity/overflow precedence when all happen together.
- Original PRNG weights, safeguards and challenge level cap.
- Mode-specific frozen/fire/locked/splitting behavior and monetization activations.

**Policy:** Do not claim to have recovered proprietary internals from screenshots. Our rules are independent product decisions documented in the other files.

## C. Outstanding factual/performance release validations
1. Actual low-end phone + iPhone + desktop browser implementation benchmarks; no such tests have occurred.
2. Statistically meaningful 10k-seed simulation and human playability testing for the chosen weights; no results yet.
3. Legal clearance for actual public game name/logo/domain and all asset/font/sound licenses.
4. Real-browser PWA offline, update and context-loss recovery, if PWA is included.
5. Measured accessibility and alternate-input usability; design intent does not guarantee conformance.

## D. Source bibliography
**Reference/genre sources (do not assume identical releases or versions):**
- Jewel Sliding Android official store: https://play.google.com/store/apps/details?id=com.sportbrain.jewelpuzzle
- Jewel Sliding iOS official store: https://apps.apple.com/us/app/jewel-sliding-block-puzzle/id1476678178
- Detailed Japanese gameplay walkthrough: https://game-mix.com/jewel-sliding-review/
- Gameplay walkthrough: https://risa-game.com/jewel-sliding/
- User gameplay video: `Screen_Recording_20261123_103834.mp4` (in this conversation).

**Technology, browser, accessibility:**
- Phaser 4.2.1 official release: https://phaser.io/download/release/v4.2.1
- Standard Phaser MIT license: https://phaser.io/download/license
- Phaser AE is a distinct engine: https://phaser.io/news/2026/07/no-you-didn-t-miss-a-3d-update
- Manrope OFL license: https://github.com/google/fonts/blob/main/ofl/manrope/OFL.txt
- Phaser input: https://docs.phaser.io/phaser/concepts/input
- Phaser scale: https://docs.phaser.io/phaser/concepts/scale-manager
- Phaser tweens: https://docs.phaser.io/phaser/concepts/tweens
- Phaser audio: https://docs.phaser.io/phaser/concepts/audio
- Unity 6.6 Web platform (alternative): https://docs.unity.com/en-us/engine/6000.6/manual/platform-specific/webgl
- PixiJS 8 renderers (alternative): https://pixijs.com/8.x/guides/components/renderers
- WCAG 2.2 Dragging Movements: https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements
- WCAG 2.2 Target Size: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum
- Web Audio autoplay: https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices
- Pointer events: https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events
- WebGL context-loss guidance: https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/webglcontextlost_event

## E. Sign-off rule
The team may treat core v1 gameplay semantics, stack target, scope and ownership as **decided** for design planning. Implementation remains on hold until the user separately authorizes it. Balance weights and performance targets are **not verified**, and public shipping requires the explicit validations above. Any rule change must update this register and the canonical gameplay/scoring document together.
