/**
 * Decides which thumbnails are drawn next. Pages arrive in batches as they
 * scroll into view; the newest batch goes first (it is what is on screen now),
 * in the order given (reading order). A page that leaves before its turn is
 * dropped, and one that leaves while being drawn is stopped, so fast scrolling
 * through a long document costs almost nothing.
 *
 * No DOM here: the queue only knows keys, and how to start and stop one job.
 */

export type RenderJob = {
  /** Stops the work. `done` must still settle. */
  cancel(): void;
  /** Settles when the work has finished, failed or been stopped. Never rejects. */
  done: Promise<unknown>;
};

export type RenderQueue<K> = {
  /** Asks for these keys, ahead of everything already waiting. Known keys keep their place. */
  request(keys: readonly K[]): void;
  /** Drops a waiting key, or stops the job that is drawing it. */
  cancel(key: K): void;
  /** Drops everything and stops every job. */
  clear(): void;
  /** Starts what the limit now allows: call it when a limit that varies has gone up. */
  poke(): void;
  /** How many keys are waiting or being drawn. */
  readonly size: number;
  has(key: K): boolean;
};

export function createRenderQueue<K>(options: {
  /**
   * How many jobs may run at once. A function is asked each time a job could start, and may
   * answer none: the queue then waits to be poked.
   */
  concurrency: number | (() => number);
  start: (key: K) => RenderJob;
}): RenderQueue<K> {
  const limit = (): number => {
    if (typeof options.concurrency !== 'function') {
      return Math.max(1, Math.trunc(options.concurrency) || 1);
    }
    const asked = Math.trunc(options.concurrency());
    return Number.isFinite(asked) ? Math.max(0, asked) : 1;
  };
  let waiting: K[] = [];
  const running = new Map<K, RenderJob>();

  function pump(): void {
    while (running.size < limit() && waiting.length > 0) {
      const key = waiting.shift() as K;
      let job: RenderJob;
      try {
        job = options.start(key);
      } catch {
        continue;
      }
      running.set(key, job);
      const finish = (): void => {
        // A key that was stopped and asked for again has a newer job by now.
        if (running.get(key) !== job) return;
        running.delete(key);
        pump();
      };
      job.done.then(finish, finish);
    }
  }

  return {
    request(keys) {
      const fresh = [...new Set(keys)].filter((key) => !running.has(key) && !waiting.includes(key));
      if (fresh.length === 0) return;
      waiting = [...fresh, ...waiting];
      pump();
    },
    cancel(key) {
      waiting = waiting.filter((other) => other !== key);
      const job = running.get(key);
      if (!job) return;
      running.delete(key);
      job.cancel();
      pump();
    },
    clear() {
      waiting = [];
      const jobs = [...running.values()];
      running.clear();
      for (const job of jobs) job.cancel();
    },
    poke() {
      pump();
    },
    get size() {
      return waiting.length + running.size;
    },
    has(key) {
      return running.has(key) || waiting.includes(key);
    },
  };
}
