import type { AudioData } from '@/engines/audio-buffer';
import { BLOCK, checkAudio, inRange, outputChannels, ticker, type RunContext } from './core';
import { s } from './strings';

export type LimitParams = {
  /** The highest level a sample may reach, in dBFS (0 is full scale). */
  ceilingDb: number;
  /** Seconds for the gain to recover after a peak. Default 0.15. */
  release?: number;
  /** Seconds the gain starts falling before a peak. Default 0.005. */
  lookahead?: number;
};

/** What the limiter did, as facts. */
export type LimitReport = {
  /** True when any sample was turned down. */
  acted: boolean;
  /** The deepest gain reduction, in dB (0 when it did not act). */
  maxReductionDb: number;
  /** How long, in seconds, the gain was below 1. */
  reducedSeconds: number;
};

export const DEFAULT_RELEASE = 0.15;
export const DEFAULT_LOOKAHEAD = 0.005;

export function checkLimit(params: LimitParams): void {
  inRange(params.ceilingDb, -20, 0, s.badCeiling);
  inRange(params.release ?? DEFAULT_RELEASE, 0.01, 2, s.badRelease);
  inRange(params.lookahead ?? DEFAULT_LOOKAHEAD, 0.0005, 0.02, s.badLookahead);
}

/**
 * A look-ahead peak limiter with one gain for all channels, so the stereo
 * image does not move. Per frame the needed gain is ceiling / peak (at most 1).
 * The gain applied is the minimum of that over a window reaching `lookahead`
 * either side, released towards 1 with a one-pole curve, then averaged over
 * the last `lookahead` (a linear ramp in and out). An average of values that
 * are each at most the needed gain is itself at most the needed gain, so no
 * sample ends above the ceiling, and the gain never jumps: there is no hard
 * clipping. A final guard clamps the rounding error of the sums.
 *
 * Linear time: the window minimum uses a monotonic queue. Works in place when
 * asked, since it only ever writes behind the frame it is reading.
 */
export function runLimit(
  audio: AudioData,
  params: LimitParams,
  inPlace: boolean,
  context?: RunContext,
): { audio: AudioData; report: LimitReport } {
  const length = checkAudio(audio);
  checkLimit(params);
  const rate = audio.sampleRate;
  const ceiling = 10 ** (params.ceilingDb / 20);
  const ahead = Math.max(1, Math.round((params.lookahead ?? DEFAULT_LOOKAHEAD) * rate));
  const recover = 1 - Math.exp(-1 / ((params.release ?? DEFAULT_RELEASE) * rate));
  const inputs = audio.channels;
  const out = outputChannels(audio, inPlace);
  const count = inputs.length;

  // Monotonic queue of frame indices whose needed gains increase from head to tail.
  const window = 2 * ahead - 1;
  const queue = new Int32Array(window + 1);
  const queued = new Float64Array(window + 1);
  let head = 0;
  let size = 0;
  // The last `ahead` released gains, for the moving average.
  const recent = new Float64Array(ahead);
  let sum = 0;
  let released = 1;
  let minGain = 1;
  let reducedFrames = 0;

  const needed = (frame: number): number => {
    let peak = 0;
    for (let c = 0; c < count; c += 1) {
      const value = Math.abs((inputs[c] as Float32Array)[frame] as number);
      if (value > peak) peak = value;
    }
    return peak > ceiling ? ceiling / peak : 1;
  };

  const tick = ticker(context, length);
  const lag = ahead - 1;
  for (let start = 0; start < length + lag; start += BLOCK) {
    tick(Math.min(start, length));
    const end = Math.min(length + lag, start + BLOCK);
    for (let i = start; i < end; i += 1) {
      // Take frame i into the window (frames past the end need no reduction).
      const value = i < length ? needed(i) : 1;
      while (size > 0 && (queued[(head + size - 1) % queue.length] as number) >= value) size -= 1;
      const slot = (head + size) % queue.length;
      queue[slot] = i;
      queued[slot] = value;
      size += 1;
      const k = i - lag;
      if (k < 0) continue;
      // The window for frame k reaches from k − (ahead − 1) to k + (ahead − 1) = i.
      while ((queue[head] as number) < k - lag) {
        head = (head + 1) % queue.length;
        size -= 1;
      }
      const lowest = queued[head] as number;
      released = Math.min(lowest, released + (1 - released) * recover);
      // The release only ever approaches 1; close enough is 1, so untouched audio stays exact.
      if (released > 1 - 1e-6 && lowest === 1) released = 1;
      const cell = k % ahead;
      sum += released - (recent[cell] as number);
      recent[cell] = released;
      // Frames before the first `ahead` average over zeros as well; count only what is there.
      const average = sum / Math.min(ahead, k + 1);
      // Rounding in the running sum must not turn "no reduction" into a tiny one.
      const gain = average > 1 - 1e-9 ? 1 : average;
      if (gain < 1) {
        reducedFrames += 1;
        if (gain < minGain) minGain = gain;
      }
      for (let c = 0; c < count; c += 1) {
        const sample = ((inputs[c] as Float32Array)[k] as number) * gain;
        (out[c] as Float32Array)[k] =
          sample > ceiling ? ceiling : sample < -ceiling ? -ceiling : sample;
      }
    }
  }
  tick(length);
  return {
    audio: { sampleRate: rate, channels: out },
    report: {
      acted: reducedFrames > 0,
      maxReductionDb: reducedFrames > 0 ? -20 * Math.log10(minGain) : 0,
      reducedSeconds: reducedFrames / rate,
    },
  };
}

/** Keeps every sample within the ceiling without hard clipping (see `runLimit`). New arrays. */
export const limit = (audio: AudioData, params: LimitParams, context?: RunContext) =>
  runLimit(audio, params, false, context);
