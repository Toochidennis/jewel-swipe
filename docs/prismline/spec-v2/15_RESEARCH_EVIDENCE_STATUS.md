# 15 — RESEARCH EVIDENCE STATUS & REFERENCE LIMITS
**Reference media inspected in the planning process:** `Screen_Recording_20261123_103834.mp4` (uploaded conversation recording; approximately 111 s); extracted contact sheets and footage-derived analysis are held by project researchers, not copied as commercial game assets. Store listings/reviews and third-party walkthroughs were used as secondary evidence.

## What may be described as observed in reference gameplay
Horizontal multi-cell jewel bars, visible board pressure/new-row preview, row clear effects/particles, score count-up, a level indicator, and a loss presentation reading 'NO SPACE LEFT' have been identified in the supplied footage. These observations DO NOT reveal the original source code or numerical probabilities.

## What remains unknown about the original (not open Prismline decisions)
- Proprietary scoring calculation, exact original combo formula, level thresholds.
- Exact reference game's deterministic/physics rules at every edge case; behavior may differ by build/mode.
- PRNG/generator weights, fairness guards and special events/extra-row triggers.
- Full logic of fire/frozen/locked/splitter stones or monetization variants.

## Our choices are independent
All v2 rules and numerical balance baselines describe **our own intended game**. Any source statement must be labeled `OBSERVED`, `PUBLICLY DOCUMENTED`, `INFERRED`, `DESIGN CHOICE`, or `VALIDATED BY IMPLEMENTATION`. Do not call a design choice 'reverse-engineered fact'.

## Key external reference / documentation starting points
- Android official listing: https://play.google.com/store/apps/details?id=com.sportbrain.jewelpuzzle
- iOS official listing: https://apps.apple.com/us/app/jewel-sliding-block-puzzle/id1476678178
- Gameplay discussion: https://game-mix.com/jewel-sliding-review/
- Another gameplay walkthrough: https://risa-game.com/jewel-sliding/
- Standard Phaser version: https://phaser.io/download/release/v4.2.1
- Phaser input: https://docs.phaser.io/phaser/concepts/input
- Phaser scaling: https://docs.phaser.io/phaser/concepts/scale-manager
- Phaser tweens: https://docs.phaser.io/phaser/concepts/tweens
- Phaser audio: https://docs.phaser.io/phaser/concepts/audio
- WCAG dragging: https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements
- WebGL context loss: https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/webglcontextlost_event
- Web Audio user gesture: https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices

Always verify APIs and licensing at the pinned version before importing packages or assets. Do not imply URLs were rechecked in this handoff merely because they are listed here.
