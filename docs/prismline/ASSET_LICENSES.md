# Prismline asset & licence register

Every shipped asset that is not plain source code is listed here (Gate 5, owner Phase E/G requirement). Reference material that is **not shipped** is listed separately.

## Shipped
| Asset | Location | Source / creator | Licence | Attribution |
|---|---|---|---|---|
| Manrope variable font | `@fontsource-variable/manrope` (npm), imported by `apps/web` | Mikhail Sharanda; packaged by Fontsource | SIL Open Font License 1.1 | Licence text shipped at `apps/web/public/licenses/Manrope-OFL.txt` |
| Music loop `music.wav` (mono PCM16, 24 kHz, 19.2 s, 921,644 B) | `apps/web/src/audio/music.wav` | Original Prismline composition, rendered offline from `synthesizeMusic(24000)` in `apps/web/src/audio/music.ts` (Codex, Gate 5); no third-party samples; a unit test checks it sample-for-sample against the source | Project-owned | None |
| Jewel, stone, board, backdrop, horizon, emblem, particle and showcase graphics | generated at runtime (`apps/web/src/art/*`, `apps/web/src/game/*`, inline SVG/CSS) | Original procedural code (Codex) | Project-owned | None |
| Sound effects | synthesized at runtime with Web Audio (`apps/web/src/audio/*`) | Original code | Project-owned | None |

No images, sprites, sound packs or fonts were downloaded from asset sites. Kenney packs (CC0) were evaluated and **not** used.

## Not shipped (reference only)
| Material | Use | Status |
|---|---|---|
| Owner's screen recording of *Jewel Sliding – Block Puzzle* (`Screen_Recording_20261123_103834.mp4`) and frames extracted from it | Analysis of composition, proportions, timing and effect types (`docs/prismline/design/REFERENCE_ANALYSIS_AND_IMPROVEMENT_PLAN.md`); stills kept in the git-ignored `test-results/reference/` of the UI worktree | Never committed or shipped; its logo, mascot, artwork, sprites, sounds and music were not copied (ADR-0018) |
