# Gate 5 — Visual & animation research summary and before-audit

**Status:** research input for Gate 5 implementation (owner authorization "GATE 5: PREMIUM VISUALS, ADVANCED ANIMATION, TURBO MODE & SPECIAL BLOCK DESIGN", 2026-11-24). Authority remains spec 05 (UI/UX/motion/audio). The frozen engine/contract 1.0.0 is not changed by Gate 5.

## 1. Research summary (Phases A, E, G, H)
Sources: Phaser 4.2.1 installed package (APIs verified in `node_modules/phaser/src` and `types/phaser.d.ts` by a Sonnet researcher), Phaser concept docs (tweens, particles, graphics), WCAG 2.2 SC 2.3.3, Kenney licence pages; game-feel principles from Jonasson & Purho "Juice it or lose it" (GDC Europe 2012), Nijman "The art of screenshake" (2013), Swink "Game Feel" (2008) — cited from memory, principles only, no assets copied.

| Technique | Use in Prismline | Decision |
|---|---|---|
| Anticipation | Select lift (scaleY ≤ 1.04, aqua rim) and a short charge before a clear | Yes; never before gravity (would delay causality) |
| Easing | `Cubic.easeOut` slide/snap, consecutive fall ticks merged into one tween per bar with `Quad.easeIn` (momentum), `Back.easeOut` score pop, `Sine.easeInOut` fades | Yes |
| Squash & stretch | Landing only: scaleY 0.94 / scaleX 1.02, bottom-anchored, ≤ 90 ms; never stretch along the length axis (would misstate cell count) | Restrained |
| Follow-through | Glints, shard trails, rebound ≤ 2 px | Yes, small |
| Hit-stop | Not a global freeze (fights the replay clock); a 40–60 ms hold before the dissolve for cascade wave ≥ 2 | Limited |
| Camera shake | Board container only (HUD and input mapping unaffected), ≤ 120 ms, ~1 px, cascade ≥ 3 waves or game over; off in Reduced Motion | Limited |
| Staggering | Clear dissolve 15–25 ms per cell left→right; inserted bars 12 ms | Yes |
| Particles | Procedural shards, soft dots, rings (`scene.add.particles` + `explode`, one pooled emitter per effect type), count caps per quality tier | Yes |
| Layered lighting | Baked into textures (specular, inner facets, edge shade); small ADD glow sprites; **no full-screen filters** (Phaser 4 has no Bloom; Glow/Blur are multi-sample offscreen passes) | Baked |
| Combo choreography | Wave n: ring + pitch +1 semitone (cap +5), particle ×1.0/1.3/1.6, gold combo label; total time capped | Yes |
| Turbo | `tweens.setGlobalTimeScale` + `time.timeScale` ≈ 1.6×, plus shortened holds from a timing table | Yes |
| Reduced motion | Own duration table (spec 05 E): no shake/squash/rings, fades only, no flashing > 3/s; default from `prefers-reduced-motion` | Required |

**Phaser 3 → 4 pitfalls:** no `preFX/postFX` (use `filters` + `enableFilters()`), no `ParticleEmitterManager`, no `tweens.timeline` (use `tweens.chain` or `add.timeline`).

**Jewel rendering:** bake one texture per colour × length (5 × 4 = 20) at device-pixel size with `Graphics.generateTexture` (or canvas textures), rebuilt on resize/DPR change. Crisp at DPR 3, no stretched facets, negligible memory. Three-part caps or NineSlice are the fallback if memory matters.

**Assets:** none external needed. Kenney Particle Pack and Puzzle Pack 1 are CC0 (licence pages checked), but procedural shards/rings keep the look original (spec 05 A) and save disk. Any future external asset goes into `docs/prismline/ASSET_LICENSES.md`.

**Audio:** runtime WebAudio synthesis through Phaser's sound-manager context (oscillators, filtered noise, envelopes): zero licence risk, no files, per-play pitch variation. Unlock on first gesture (Phaser handles `locked`/`unlock`), never play on load/tab restore; master ≤ 0.5, cue peak ≤ 0.25, ±3 % pitch jitter, 40 ms same-cue debounce, ≤ 4 voices, SFX volume + mute persisted. No background music (owner: not required).

**Performance (web.dev rendering principles applied):** DOM HUD writes only on change, transform/opacity animations only; no per-frame Graphics redraw; pooled sprites and emitters; pause tweens/audio on `visibilitychange`; quality tiers (Full / Reduced effects / Reduced motion) with automatic demotion if frame time > 20 ms for 2 s; measure with GPU, report software-rendered numbers separately.

## 2. Before-audit (Gate 4 build `d1bc067`, real app, Playwright, 6 viewports)
Screenshots: `reports/logs/PHASE_5/before/` (start, dragging, clearing, after for desktop 1280×800, desktop-short 1280×620, tablet 768×1024, mobile 360×740, phone 390×844, small 320×568) plus a video per viewport in the audit artifacts.

| # | Finding | Severity |
|---|---|---|
| B1 | Desktop and short desktop: board is small (≈ 280–400 px wide, ≈ 22–31 % of width) with large dead side areas; HUD row is wider than the board, so the column looks misaligned; header consumes ≈ 20 % of short-desktop height | Major (composition) |
| B2 | Board reads as a spreadsheet: bright, heavy, rounded empty cells dominate; no board frame/well; no depth separation between board and background | Major |
| B3 | Jewels are matte pastel tiles with one bevel; no specular highlight, inner reflection, luminous edge or depth shadow — not "luminous crystal" | Major |
| B4 | Drag shows the bar twice (original + outline ghost); legal range is not clearly communicated; blocked directions not shown | Major (interaction clarity) |
| B5 | Animations are functional but flat: linear-feeling slides/falls, no landing response, clears are a simple fade with a "+100" text; no cascade escalation; no level-up or rising-row emphasis | Major (game feel) |
| B6 | Phones: ≈ 8 % empty above the header and ≈ 10 % below the hint; the board could gain height | Minor |
| B7 | HUD: three stats spread thinly with a bulky "New game" button competing with the score; no settings entry (speed, motion, sound) | Minor |
| B8 | NEXT ROW strip uses full cell size and weight, competing with the board instead of reading as a preview | Minor |
| B9 | No audio, no speed/motion settings | Gate 5 scope |
