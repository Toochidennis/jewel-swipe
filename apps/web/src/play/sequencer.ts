/** Cancellation is synchronous: settle the display, then release the engine adapter lock. */
export class Sequencer {
  private generation = 0;
  private active = false;
  constructor(
    private readonly settle: () => void,
    private readonly unlock: () => void,
    private readonly cancel: () => void,
  ) {}
  skip(): void {
    this.generation++;
    try {
      this.cancel();
    } finally {
      this.finish();
    }
  }
  private finish(): void {
    if (!this.active) return;
    this.active = false;
    try {
      this.settle();
    } finally {
      this.unlock();
    }
  }
  async run(stages: readonly (() => Promise<void>)[]): Promise<void> {
    const generation = ++this.generation;
    this.active = true;
    try {
      for (const stage of stages) {
        if (generation !== this.generation) return;
        await stage();
      }
    } finally {
      if (generation === this.generation) this.finish();
    }
  }
}
