/**
 * A watchdog on a codec pipeline: if nothing has been decoded or encoded for `seconds`, the job
 * is stopped in words instead of waiting for ever. Some browsers configure a decoder or encoder
 * that then neither produces output nor reports an error (other WebKit ports, locked-down
 * devices); without this a person would watch a progress bar that never moves.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** How long a re-encode may go without a frame decoded or encoded before it is stopped. */
export const STALL_SECONDS = 20;

/** How often the watchdog looks at the clock. */
const CHECK_MS = 250;

/**
 * A gap this long between two looks means the timers were not running: the page was suspended
 * (a phone switched to another app, a laptop asleep). The codecs were suspended with it, so that
 * time is not theirs to answer for.
 */
const SUSPENDED_MS = 5_000;

export type Clock = {
  now(): number;
  every(ms: number, tick: () => void): () => void;
};

const realClock: Clock = {
  now: () => performance.now(),
  every(ms, tick) {
    const id = setInterval(tick, ms);
    return () => clearInterval(id);
  },
};

/** The error a stalled pipeline ends in. */
export function stalledError(seconds = STALL_SECONDS): ToolError {
  return new ToolError(s.codecsStalled, { detail: s.codecsStalledDetail(seconds) });
}

export class Watchdog {
  /** Set once the pipeline has stalled; the job must end with it. */
  stalled: ToolError | null = null;
  private last: number;
  private lastLook: number;
  private stop: (() => void) | null;
  private readonly tripped: Promise<never>;
  private reject: (error: ToolError) => void = () => undefined;

  /**
   * `onStall` releases everything (closes the decoder and encoder); it runs once, before every
   * promise passed to `guard` is settled with the stall error.
   */
  constructor(
    private readonly onStall: () => void,
    private readonly seconds = STALL_SECONDS,
    private readonly clock: Clock = realClock,
  ) {
    this.last = clock.now();
    this.lastLook = this.last;
    this.tripped = new Promise<never>((_, reject) => {
      this.reject = reject;
    });
    // Nobody may be waiting when it trips; that is not an unhandled rejection.
    this.tripped.catch(() => undefined);
    this.stop = clock.every(CHECK_MS, () => {
      const time = this.clock.now();
      if (time - this.lastLook >= SUSPENDED_MS) this.last = time;
      this.lastLook = time;
      if (time - this.last >= this.seconds * 1000) this.trip();
    });
  }

  /** Something was decoded or encoded: the pipeline is alive. */
  beat(): void {
    this.last = this.clock.now();
  }

  /** Settles with `promise`, or with the stall error if the pipeline stalls first. */
  guard<T>(promise: Promise<T>): Promise<T> {
    if (this.stalled) {
      promise.catch(() => undefined);
      return Promise.reject(this.stalled);
    }
    return Promise.race([promise, this.tripped]);
  }

  /** Stops watching (the job finished or failed in another way). */
  dispose(): void {
    this.stop?.();
    this.stop = null;
  }

  private trip(): void {
    if (this.stalled) return;
    this.stalled = stalledError(this.seconds);
    this.dispose();
    try {
      this.onStall();
    } finally {
      this.reject(this.stalled);
    }
  }
}
