/** In-process per-channel promise queue that serializes state transitions. */
export class KeyedMusicLock {
  private readonly tails = new Map<string, Promise<void>>();

  async withLock<T>(key: string, fn: () => T | Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = previous.then(() => current);
    this.tails.set(key, chained);

    await previous;
    try {
      return await fn();
    } finally {
      release();
      void chained.then(() => {
        if (this.tails.get(key) === chained) {
          this.tails.delete(key);
        }
      });
    }
  }
}
