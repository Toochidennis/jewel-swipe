import type { Bar } from '@prismline/game-contracts';
import type { GameSession, SessionResult } from './session';

/** Selection is presentation only. Destinations always come from the engine. */
export class BarSelection {
  bar: Bar | undefined;
  targets: readonly number[] = [];
  x = 0;
  private runId = '';
  private turn = 0;
  constructor(private readonly session: GameSession) {}

  select(id: number): boolean {
    if (this.session.isBusy || this.session.state.phase !== 'READY') return false;
    const bar = this.session.state.bars.find((item) => item.id === id);
    if (!bar) return false;
    this.bar = bar;
    this.targets = [...this.session.legalTargets(id)].sort((a, b) => a - b);
    this.x = bar.x;
    this.runId = this.session.state.runId;
    this.turn = this.session.state.turnNumber;
    return true;
  }
  step(direction: -1 | 1): void {
    const choices = this.targets.filter((x) => (direction < 0 ? x < this.x : x > this.x));
    const next = direction < 0 ? choices.at(-1) : choices[0];
    if (next !== undefined) this.x = next;
  }
  cancel(): void {
    this.bar = undefined;
    this.targets = [];
  }
  commit(): SessionResult | undefined {
    const bar = this.bar;
    const x = this.x;
    this.cancel();
    if (
      !bar ||
      this.session.isBusy ||
      this.runId !== this.session.state.runId ||
      this.turn !== this.session.state.turnNumber ||
      !this.session.legalTargets(bar.id).includes(x)
    )
      return;
    return this.session.submit(bar.id, x);
  }
  announcement(): string {
    const bar = this.bar;
    if (!bar) return '';
    const columns = this.targets.map((x) => x + 1);
    return `Bar ${bar.id}, length ${bar.length}, row ${bar.y + 1}, column ${bar.x + 1}; ${columns.length ? `can move to columns ${columns.join(', ')}` : 'cannot move'}. Preview column ${this.x + 1}.`;
  }
}
