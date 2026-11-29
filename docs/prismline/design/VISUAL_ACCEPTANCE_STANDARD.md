# Prismline visual acceptance standard — glass illusion & realistic animation (BINDING)

**Owner order (2026-11-25):** "the blocks must give a clear and realistic illusion of glass … the animation must also give a clear and realistic illusion." This standard is **mandatory for Codex** on every UI round and is the **checklist Claude reviews against**. A round passes only when **every** item below passes on real screenshots and frame strips of the running game (desktop 1280×800, phone 390×844 at DPR 3, small 320×568). Any failed item = the round is rejected and reworked. "Tests pass" never overrides a visual failure. Mockups or generated images are not evidence.

## A. Glass blocks — every item must be visibly true
| # | Criterion | How Claude checks |
|---|---|---|
| A1 | **Reads as glass at first glance**, not plastic, candy, paint or a flat button. A neutral viewer would say "glass/crystal". | Full-board screenshot at 100 % zoom |
| A2 | **Pure, deep, saturated colour**: rich dark core and luminous edge in the same hue; no grey/white wash anywhere except tiny speculars; five hues clearly distinct (pink ≠ violet, blue ≠ cyan, yellow never olive). | Crop of each hue |
| A3 | **Transparency is perceptible**: the dark board/grid faintly shows through the centre of every block (body never fully opaque in the middle, never below ~0.78 alpha). | Zoomed crop over a grid line |
| A4 | **Depth/thickness**: a bright fresnel rim, an inner shadow and a darker core give a convincing slab thickness; the block looks like it has volume, not like a sticker. | Zoomed crop |
| A5 | **One consistent light source** (top-left) for every block: specular streak + sharp highlight top-left, light pooled as a caustic on the bottom edge, contact shadow below/right. Never contradictory highlights. | Several blocks side by side |
| A6 | **Specular is crisp and small**, never touching or crossing the rim, never a large white overlay. | Zoomed crop |
| A7 | **Long bars (2–4) are one continuous glass body** — no per-cell tiling, no repeated per-cell highlights, no visible seams. | Length-4 crop |
| A8 | **Crisp at DPR 3**: no blur, banding, jagged edges or halo artefacts. | Phone screenshot |
| A9 | **Light reacts**: selected/dragged bar brightens with an inner glow (not flat white paint); clearing rows light up from inside the glass. | Drag + clear frames |
| A10 | NEXT strip and stone (game-over) variants use the same material language (thin glass / matte stone), consistent with A1–A8. | Screenshots |

## B. Realistic animation — every item must be visibly true in 30 fps frame strips
| # | Criterion | How Claude checks |
|---|---|---|
| B1 | **Physical motion, never linear**: falls accelerate (gravity), slides ease out with a tiny settle; nothing moves at constant speed unless it is a light sweep. | 30 fps strip of a slide and a fall |
| B2 | **Mass and impact**: landing bars show a brief compression/settle (≤ 2 px rebound) and a small impact cue (glint/dust) proportional to the drop height. | Strip at landing |
| B3 | **Whole stacks fall together**: after a clear every unsupported bar starts falling in the same frame and moves as one mass (reference: the entire stack drops within ~1–2 frames); no row-by-row staircase. | Strip after a clear with a tall stack |
| B4 | **Glass breaks like glass**: a clearing bar cracks/flashes from inside, then shatters into **faceted shards that keep the bar's colour**, fly outward with spin, are pulled down by gravity and fade — not generic dots or confetti that ignore the material. | Strip of a clear |
| B5 | **Light behaves like light**: sweeps and glows are additive, travel across the glass, and fall off smoothly; no flat opaque overlays. | Strip of a clear and a level-up |
| B6 | **Continuity**: every frame is a plausible state — no teleporting, flicker, popping of blocks, double images, or blocks overlapping. | Full strip review |
| B7 | **Causality and readability**: the player can always see what moved, what cleared and what fell, in that order; effects never hide the board state. | Strip review |
| B8 | **Timing**: single-clear turn ≈ 0.8–1.0 s, no-clear ≈ 0.35–0.5 s, gravity ≈ 60–70 ms per row (accelerating); Turbo ≈ 0.6×; Reduced Motion keeps meaning with fades only. | Measured stage timings |
| B9 | **Smoothness**: ≥ 55 fps on the reference laptop GPU during clears and cascades; no hitch on first interaction. | Measured fps |
| B10 | Special-block effects (when built) follow B1–B9 and each has a distinct, physically plausible motion signature (beam travels, blast expands with falloff, shards obey gravity). | Strips per special |

## C. Evidence Codex must provide with every UI round
Screenshots `test-results/screenshots/<project>-glass-*.png` (desktop, phone, small), zoomed crops of each hue and a length-4 bar, and 30 fps frame strips (`test-results/screenshots/*-frames.png`) of: a slide, a fall + landing, a clear (shatter), a whole-stack fall after a clear, a cascade, and a level-up. Measured stage timings and fps. Claude then makes independent captures of the running game and checks every item; the owner has final say.
