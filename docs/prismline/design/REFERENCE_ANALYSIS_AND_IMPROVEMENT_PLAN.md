# Reference analysis (Jewel Sliding recording) and Prismline improvement plan

**Status:** analysis + proposal for the owner (2026-11-25). The owner has rejected the current presentation ("the current game we have built is not accepted") and ordered that Prismline match and exceed the reference game's quality. Nothing here changes the frozen engine/contract by itself; items marked **DECISION** need the owner's explicit approval (and, for rules, a change request).

## 0. Method (what was actually examined)
- Source: owner's screen recording `Screen_Recording_20261123_103834.mp4` (110.7 s, 720×1600 portrait, ~44 fps, with audio) of **Jewel Sliding – Block Puzzle** (iOS/Android; 4.7★, ~14k ratings on the App Store).
- Overview: 1 frame / 2 s (55 frames). Detail bursts: 8–15 fps around a single clear (35.6–38.8 s), a drag + rise + clear (74.6–77.6 s), level-up (87.6–92.1 s), game over (97.6–101.6 s). Audio: 22 kHz mono, 20 ms RMS envelope, onset detection, spectral centroid/peak per onset.
- Online: App Store / Google Play descriptions and walkthrough pages (rules, combo bonus, "fire stone" special), game-feel literature (Jonasson & Purho; Swink; Gamedeveloper "juice" articles).
- Limits: one ~85 s gameplay session; scores/levels observed only up to level 2; some rules inferred from footage (marked "inferred").

## 1. What the reference does

### 1.1 Screen composition (portrait phone, 720×1600 measured)
| Element | Measurement / observation |
|---|---|
| Board | 8 × 10 **square** cells (~86 px), **≈ 95 % of screen width** (16 px side margins), ≈ 54 % of height; centred; vertical position slightly below centre |
| Board surface | dark translucent violet panel with **thin, faint grid lines** (no heavy cell "sockets"); background visible through it |
| Board frame | thin rim; turns **red and glowing** when the stack is high (danger state, from ~86 s) |
| Background | vivid violet/magenta galaxy (stars, nebula glow), dark mountain silhouette at the bottom; strong colour, low detail behind the board |
| HUD | one compact band at the top: Home icon · "SCORE" + value · centre avatar badge with **level label "Lv.01" and a level-progress bar** · "BEST" with crown + value · Settings icon. Values in bold white/gold, labels tiny |
| Next row | **slim strip directly under the board** (≈ 1/3 cell height), same width, showing the coloured bars of the next row |
| Other | banner ads at the very bottom (out of scope for Prismline) |

### 1.2 Blocks (the core visual)
- Highly **saturated candy-glass** bars: blue, orange-red, yellow, pink, green (5 colours).
- Each bar fills its cells almost completely (gaps ≈ 2 px), **rounded corners**, a lighter raised **inner pillow** panel, a **white specular streak** near the top, darker rim in the same hue. Long bars are one continuous body.
- Very high contrast against the dark board: the blocks are by far the brightest objects.

### 1.3 Interaction (measured)
| Moment | Behaviour |
|---|---|
| Touch a bar | bar turns **near-white/glowing** instantly; a translucent **vertical lane** lights the bar's columns over the full board height |
| Drag | bar follows the finger horizontally (blocked by neighbours); lane moves with it |
| Release | no visible snap tween at 15 fps (≤ 70 ms); colour returns |

### 1.4 Turn presentation timeline (measured from frames)
Single clear (release at 37.60 s): unsupported bar drops **one row in ≈ 70 ms** → completed row holds ≈ 130 ms → row **dims/desaturates ≈ 130 ms** → becomes a glowing violet energy strip and **bursts sideways into confetti-like jewel shards** while the bars above fall in and the board rises (≈ 400 ms, overlapped) → score popup "+8" pops near the action and fades (≈ 0.5–1 s, non-blocking). **Release → settled ≈ 0.87 s.**
Drag + rise (release 75.93 s): the moved bar falls (no row completes), then the board **rises one row** and the new row enters from the bottom strip (≈ 130 ms); a bar then falls into the new row's gap, completing it, and it clears with the same dim → strip → burst (76.47–77.0 s). Cascade (70.5–71.6 s): row 8 completes and clears (wave 1), bars above fall, row 9 completes and clears (wave 2), **then** the new row rises in (71.5 s); one "+32" popup for the turn.
**Correction (2026-11-25):** an earlier reading claimed the reference rises *before* clearing. Frame-by-frame re-examination shows the reference uses **the same order as Prismline's canonical rules (02 R09)**: slide → gravity → clear waves → shift up + insert → gravity → clear waves. The rise only looks immediate because it is fast and often happens on turns without a pre-insertion clear.
Gravity is fast (~70 ms per row); motion is snappy, effects are rich but short and overlapped.

### 1.5 Feedback events
| Event | Reference presentation |
|---|---|
| Score popup | blue-white glowing number at the cleared area, **pop-in scale** then fade ~1 s; HUD score counts up |
| Combo / multi-line | bigger numbers ("32"), more particles |
| Level up | **golden light streak sweeps across the top of the board** and reveals "LEVEL 2" (gold, glowing) for ≈ 1.6 s; **does not block play**; HUD score digit glows |
| Danger | board frame **red glow** when the stack is high |
| Game over | final rise fills the top → screen dims, **"NO SPACE LEFT"** (bold white) centred, then blocks turn **grey stone in a top-to-bottom wave** (~1 s); then a revive offer (ads — out of scope) |
| Hint | a pointing-hand tutorial overlay on a bar early in play |

### 1.6 Audio (measured)
- Loudest layer: **upbeat background music** (kick ~40–80 Hz, hats ~3.5 kHz, onsets every 0.2–0.3 s, ≈ 100 bpm), peaks ≈ −5 dBFS.
- SFX much softer (≈ −17 to −23 dB): **tonal chimes ~1.0–1.2 kHz** on select/move, brighter bursts (0.5–2.3 kHz) on clears and game over.

### 1.7 Rules as observed / documented
- Slide bars horizontally; no rotation; full row clears; multiple lines in one turn = combo with bonus; game over when blocks reach the top line; one new row rises after every move, after the move's own clears (same order as ours).
- **Scoring (read from the HUD):** every single-row clear = **+8** (6 observations); a 2-row, 2-wave cascade = **+32** shown as one popup (several observations). The formula consistent with all observations: **turn points = 8 × rows cleared in the turn × number of clear waves in the turn** (1 row → 8; 2 rows in one wave → 16; 2-wave cascade → 32; 3 waves × 3 rows → 72). HUD counts up to the new total over ≈ 0.6 s. Level thresholds could not be determined from this clip.
- **"Fire stone" special:** eliminates all blocks of the same colour (store description) — colour matters for specials.

## 2. Prismline today vs the reference (gap analysis)
| Area | Prismline (Gate 5 build) | Reference | Gap |
|---|---|---|---|
| Board share of phone width | ≈ 90–92 % | ≈ 95 % | small |
| Board surface | inset socket cells, dark slate | faint thin grid on translucent panel over vivid backdrop | **large** (ours reads technical/flat) |
| Background | flat dark navy | vivid luminous scene | **large** |
| Block colour/material | muted crystal tones, diagonal facet marks, dark lower band | saturated candy-glass, white specular, pillow bevel | **large** |
| Selection | lift + rim + lit track on the row | whole bar glows white + full-height column lane | medium |
| Gravity speed | 120–280 ms per fall | ≈ 70 ms per row, snappy | medium (ours feels slower) |
| Clear | flare + sweep + shards + ring (good) | dim → energy strip → wide confetti burst, overlapped with next motion | medium |
| Rise / new row | coordinated rise (good) | rise immediately after move, very fast | small–medium |
| Score popup | gold text float | glowing pop-in number, HUD count-up | small |
| Level-up | HUD pulse + ring | golden sweep banner over the board, non-blocking | medium |
| Danger | coral tint on top rows | red glowing board frame | small |
| Game over | coral cause markers + compact card | "NO SPACE LEFT" + petrify wave | medium (ours is clearer about cause; theirs more dramatic) |
| HUD | text stats + New game button | compact icon band, avatar/level progress bar, crown on best | medium |
| Audio | soft synthesized SFX, no music | music-led, soft chimes | medium |
| Overall energy | calm, "premium dark" | bright, juicy, playful | **large — the main reason the owner rejects ours** |

## 3. What we may and may not copy (non-negotiable)
- **May match:** the game mechanics already in our rules, the layout proportions, readability, block saturation and material *quality*, animation *timing and choreography*, effect *types* (sweeps, bursts, petrify, danger glow), HUD information architecture, audio *character*. These are ideas and conventions, not protected expression.
- **May not copy:** Jewel Sliding's name/logo, the astronaut mascot or avatar, its exact background artwork, its exact gem sprites, UI artwork, sounds or music. Spec 05 also requires an original identity; the current spec ("zero dependence on the original game's purple cosmic UI") must be **revised by the owner** if we adopt a similarly vivid cosmic palette (**DECISION D1**). Recommendation: an original, equally vivid scene (e.g. a deep aurora/gem-cavern sky in our own colours) rather than violet galaxy + mountains.

## 4. Rule differences that need an owner decision
| # | Difference | Our canonical rule | Options |
|---|---|---|---|
| **D2** | **Rise timing** — corrected: the reference uses the **same order** as 02 R09 | same | No rule change needed to match the reference; presentation makes the rise fast (≈ 130 ms) and overlaps it with the burst tail |
| **D3** | **Score scale:** reference turn points = 8 × rows × waves (inferred from HUD) | 02 R07: 100 × rows × min(wave,5) + 50 × (rows−1), per wave | owner chose to match the reference → rules change R07 (rules/balance 2.1), contract 2.0 (score reported per turn or per wave with the new formula), new goldens, new 10k simulation |
| **D4** | **Colour-based special** ("fire stone" clears a colour) | colours cosmetic; specials proposal is occupancy-based | keep occupancy-based specials (proposal), or allow colour mechanics (major design change) |
| **D5** | **Music** | owner earlier: no music just for its own sake | add an original, looping, low-fatigue track with its own volume (default on/off?) |
| **D6** | **Level-progress bar + avatar badge** | level is display-only (03 B) | progress bar to next level is presentation-only → no rule change; avatar must be original (or drop it) |

## 5. Target design for Prismline ("same quality, even better")

### 5.1 Art direction (replaces "restrained Mineral Atelier")
- **Backdrop:** original vivid scene (recommended: deep aurora sky over a crystal-cavern horizon, slow parallax glow, a few twinkles); colour field rich but low-detail behind the board; dims behind overlays.
- **Board:** translucent dark glass panel, **thin faint grid lines**, soft inner shadow, thin rim; rim turns into a **red pulsing glow** in danger.
- **Blocks:** saturated **candy-glass** material in 5 original hues; full-cell fill with 2 px gaps; rounded corners; raised inner panel; **white specular streak**; hue-matched darker rim; long bars one continuous body; crisp at DPR 3 (baked textures, which we already have).
- **Typography:** bold rounded display numerals for score/popups (Manrope ExtraBold is acceptable; heavier weight than now).

### 5.2 Layout (portrait first)
- Board **≈ 94–96 % of width** on phones (12–16 px margins), square cells, vertically centred within the space between the HUD band and the preview strip.
- **HUD band:** icons left/right (Home → pause/menu, Settings), SCORE left, original **level emblem** centre with "Lv. N" and a **progress bar to the next level** (presentation of rowsClearedTotal % 10), BEST with crown right; numbers bold.
- **Next row:** slim strip glued to the board bottom (≈ 1/3 cell), labelled subtly; exact preview.
- Desktop/tablet: same composition, centred, board height-limited; optional side info.

### 5.3 Interaction
- Touch: bar **glows bright/white-hot** + **full-height column lane** in the bar's columns; legal-range end-stops kept (our improvement); drag follows finger with zero lag; release snaps ≤ 80 ms with a tiny settle.
- Invalid: short shake + red flash of the end-stop. Tap-to-select + keyboard kept (our accessibility advantage).

### 5.4 Timeline (target Normal; Turbo ≈ ×0.6; Reduced = fades)
| Stage | Target |
|---|---|
| Release snap | 60–80 ms |
| Gravity | **≈ 70 ms per row**, accelerate (ease-in), land with 60 ms squash-settle + dust glints |
| Completed row hold | 100–130 ms (row lights up) |
| Dim/charge | 100–130 ms (row desaturates, energy strip forms) |
| Burst | 250–350 ms confetti-style jewel shards sweeping outwards + glow strip; **overlapped** with the next falls/rise |
| Rise / new row | 120–150 ms, starts as soon as the engine order allows (overlaps burst tail) |
| Score popup | pop-in 120 ms, hold, fade by 900 ms — never blocks |
| Typical single-clear turn | **≈ 0.8–0.9 s** (reference 0.87 s); no-clear turn ≈ 0.35–0.45 s |
| Level-up | golden sweep banner over the board top, ≈ 1.5 s, non-blocking, chime |
| Cascades | each wave brighter/bigger burst + rising pitch, combo label ("Combo ×2"), total capped |
| Game over | final rise → dim → **"NO SPACE LEFT"**-style original title (e.g. "TOP REACHED") → petrify wave top-to-bottom ~1 s → result card below the board (cause markers kept — our improvement) |

### 5.5 Audio
- Original upbeat-but-light **music loop** (if D5 approved) with its own volume, ducked under SFX; SFX: bright chimes for select/slide (pitch by column), soft thud for landing, sparkling burst for clears (pitch ladder for combos), whoosh for rise, fanfare for level-up, descending tones for game over.

### 5.6 "Even better" than the reference
- No ads, no interruptions; instant restart.
- Clear cause-of-loss markers, deadlock prompt, undo-free fairness (locked preview shown).
- Accessibility the reference lacks: tap/keyboard play, reduced motion, colour-independent glyphs, volume controls.
- Turbo mode for experts; deterministic replays and seeds (shareable daily seed later).
- Special blocks (after approval) with readable, original identities.

## 6. Execution plan (if the owner approves)
1. **Owner decisions** D1–D6 (fast questionnaire).
2. **Art pass (Codex):** backdrop, board panel, candy-glass blocks, HUD band with level emblem + progress, preview strip, danger glow — screenshot parity check at 390×844 and 360×740 **side by side with the reference frames**.
3. **Motion pass (Codex):** retime to §5.4, selection glow + column lane, overlapped clear/rise choreography, level-up sweep banner, petrify game over.
4. **Audio pass:** SFX re-voicing; music loop if approved.
5. **Review (Claude):** frame-burst comparison against the reference at the same fps (timing table within ±20 %), screenshots at all six viewports, independent Opus code review; owner playtest on a real phone.
6. If D2/D3/D4 are approved: separate engine/contract change request with goldens, replays and a new 10k-seed simulation before any UI work depends on it.

## Sources
- Jewel Sliding – Block Puzzle (App Store): https://apps.apple.com/us/app/jewel-sliding-block-puzzle/id1476678178
- Jewel Slider: Drop Down Puzzle (Google Play): https://play.google.com/store/apps/details?id=com.jewel.slider.drop.down.puzzle.slide.gem.block.sliding.game
- Walkthrough/tips: https://appsmenow.com/walkthrough/173140-jewel-sliding-block-puzzle
- Game juice: https://www.gamedeveloper.com/design/3-game-juice-techniques-from-slime-road ; https://medium.com/@dvdfu/practical-juicing-for-game-devs-efe9b06c246b ; https://gamedeveloper.com/design/6-mistakes-that-ll-drain-the-juice-out-of-your-game
