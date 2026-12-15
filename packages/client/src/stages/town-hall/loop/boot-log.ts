/** One step of start-up and how long it took. */
export interface BootStep {
  name: string;
  ms: number;
}

/**
 * Times the steps of start-up, so a slow one can be found by name
 * (`__ez.boot.steps` in the console). It also tells whoever shows the loading
 * line which step is running.
 */
export class BootLog {
  readonly steps: BootStep[] = [];
  /** Called when a step begins, with its name. */
  onStep: (name: string) => void = () => {};
  private readonly started = performance.now();

  /** Milliseconds since the log was made. */
  get total(): number {
    return performance.now() - this.started;
  }

  step<T>(name: string, work: () => T): T {
    this.onStep(name);
    const t0 = performance.now();
    const result = work();
    this.steps.push({ name, ms: Math.round(performance.now() - t0) });
    return result;
  }

  async stepAsync<T>(name: string, work: () => Promise<T>): Promise<T> {
    this.onStep(name);
    const t0 = performance.now();
    const result = await work();
    this.steps.push({ name, ms: Math.round(performance.now() - t0) });
    return result;
  }
}
