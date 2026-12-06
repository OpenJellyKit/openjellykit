/**
 * A clock for live audio that keeps going when the audio clock does not.
 *
 * `AudioContext.currentTime` only moves while the device is taking sound from
 * the browser. With no usable output (no device, some remote desktops and
 * virtual machines, a headless test runner) a browser can report a context
 * that never reaches `running`, or one whose clock never moves, and a tool
 * that takes its beat or its countdown from that clock says it is playing
 * while nothing on screen moves. This clock follows the audio clock while it
 * runs and the monotonic clock while it does not, and never jumps when it
 * changes from one to the other.
 */

/** Real time, in milliseconds, over which the audio clock must be seen to move. */
export const STALL_MS = 400;
/**
 * Once the audio clock has started, it must keep up with at least this share
 * of real time over each window of `STALL_MS`. A real device's clock keeps up
 * to within a fraction of a percent; a clock that creeps is as good as stopped.
 */
export const MIN_AUDIO_RATE = 0.5;

export type ClockReaders = {
  /** The audio clock, in seconds: `AudioContext.currentTime`. */
  audio: () => number;
  /** Whether the audio context says it is running. */
  running: () => boolean;
  /** A monotonic clock, in milliseconds: `performance.now()`. */
  monotonic: () => number;
};

export type AudioClock = {
  /**
   * Reads both clocks and returns the time, in seconds, on the timeline the
   * tool keeps its schedule on. It starts at the audio clock's reading, never
   * goes back, and moves at the audio clock's pace while that runs and at real
   * time's while it is stalled. Call it at least every few hundred
   * milliseconds while playing: each call is also the check for a stall.
   */
  now: () => number;
  /** Converts a time on the timeline to the audio clock, for scheduling sound. */
  toAudio: (time: number) => number;
  /** True while the audio clock is stalled, so nothing can be heard. */
  readonly stalled: boolean;
};

/**
 * Pure: everything it knows comes from `read`. `onChange` is called with
 * `true` when the audio clock is found stalled and with `false` when it starts
 * running again; it is not called while the clock behaves.
 *
 * A stall is a window of at least `STALL_MS` of real time in which the context
 * was not running at its end, or the audio clock did not move at all (the
 * first window, which leaves a slow device time to open) or moved less than
 * `MIN_AUDIO_RATE` of the real time that passed (every later window).
 */
export function createAudioClock(
  read: ClockReaders,
  onChange?: (stalled: boolean) => void,
): AudioClock {
  let stalled = false;
  let firstWindow = true;
  /** While running, timeline = audio + offset. */
  let offset = 0;
  /** While stalled, timeline = anchor + real seconds since anchorAt. */
  let anchor = read.audio();
  let anchorAt = read.monotonic();
  let windowAudio = anchor;
  let windowAt = anchorAt;
  let last = anchor;

  const now = (): number => {
    const audio = read.audio();
    const at = read.monotonic();
    const timeline = stalled ? anchor + (at - anchorAt) / 1000 : audio + offset;
    const elapsed = at - windowAt;
    if (elapsed >= STALL_MS) {
      const moved = audio - windowAudio;
      const keepsUp =
        read.running() && (firstWindow ? moved > 0 : moved >= (elapsed / 1000) * MIN_AUDIO_RATE);
      firstWindow = false;
      windowAudio = audio;
      windowAt = at;
      if (keepsUp === stalled) {
        stalled = !keepsUp;
        // Both sides of the change start from the time already shown, so nothing jumps.
        const from = Math.max(last, timeline);
        if (stalled) {
          anchor = from;
          anchorAt = at;
        } else {
          offset = from - audio;
        }
        onChange?.(stalled);
      }
    }
    last = Math.max(last, stalled ? anchor + (at - anchorAt) / 1000 : audio + offset);
    return last;
  };

  return {
    now,
    toAudio: (time) => time - offset,
    get stalled() {
      return stalled;
    },
  };
}

/** The clock of a live `AudioContext`, read against `performance.now()`. */
export function contextClock(
  context: BaseAudioContext,
  onChange?: (stalled: boolean) => void,
): AudioClock {
  return createAudioClock(
    {
      audio: () => context.currentTime,
      running: () => context.state === 'running',
      monotonic: () => performance.now(),
    },
    onChange,
  );
}
