import type { Bar } from '@prismline/game-contracts';
import type { GameSession } from '../game/session';
import type { GameShell } from '../game/shell';
import type { PlayScene } from '../game/scene';
/** Keyboard navigation is presentation-only; targets still come from the engine. */
export class KeyboardController {
  private focusedId: number | undefined;
  constructor(
    private readonly scene: PlayScene,
    private readonly session: GameSession,
    private readonly shell: GameShell,
    private readonly focus: (bar: Bar) => void,
  ) {}
  handle(key: string): boolean {
    if (this.scene.paused || this.session.isBusy || this.session.state.phase !== 'READY')
      return false;
    if (this.scene.chosen.bar) {
      if (key === 'ArrowLeft' || key === 'ArrowRight')
        this.scene.stepSelection(key === 'ArrowLeft' ? -1 : 1);
      else if (key === 'Enter' || key === ' ') this.scene.confirmSelection();
      else if (key === 'Escape') this.scene.cancelSelection();
      else return false;
      return true;
    }
    const bars = [...this.session.state.bars].sort((a, b) => a.y - b.y || a.x - b.x);
    if (!bars.length) return false;
    let index = bars.findIndex((bar) => bar.id === this.focusedId);
    if (key.startsWith('Arrow')) {
      index =
        (index + (key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1) + bars.length) % bars.length;
      const bar = bars[index];
      if (bar) {
        this.focusedId = bar.id;
        this.focus(bar);
        this.shell.message(
          `Bar ${bar.id}, length ${bar.length}, row ${bar.y + 1}, column ${bar.x + 1}. Enter to select.`,
        );
      }
    } else if (key === 'Enter' || key === ' ') {
      const bar = bars[index < 0 ? 0 : index];
      if (bar) this.scene.selectBar(bar.id);
    } else return false;
    return true;
  }
}
