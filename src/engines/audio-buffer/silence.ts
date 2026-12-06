import { ToolError } from '@/lib/errors';
import { dbToGain, frameCount, type AudioData } from './dsp';
import { s } from './strings';

/** Loudness is measured over 10 ms windows: short enough to find the gap between two words. */
const WINDOW_SECONDS = 0.01;
/** Each cut is smoothed with a fade this long on both sides, so it does not click. */
const SPLICE_FADE_SECONDS = 0.003;

export const MIN_SILENCE_DB = -100;
export const MAX_SILENCE_SECONDS = 600;

export type SilenceScope = 'all' | 'edges';

export type SilenceOptions = {
  /** A 10 ms window whose RMS level is at or below this, in dBFS, is silent (in every channel). */
  thresholdDb: number;
  /** A pause inside the audio is shortened only when it lasts at least this many seconds. */
  minSilence: number;
  /** Seconds of each shortened pause to leave in place (0 removes it). */
  keep: number;
  /** 'edges' trims only the start and end; 'all' also shortens pauses inside. */
  scope: SilenceScope;
};

/** A stretch of frames, start inclusive and end exclusive. */
export type FrameRange = { start: number; end: number };

/** The silent stretches, in frames, at window resolution (the last window may be shorter). */
export function findSilence(audio: AudioData, thresholdDb: number): FrameRange[] {
  const length = frameCount(audio);
  const size = Math.max(1, Math.round(audio.sampleRate * WINDOW_SECONDS));
  const limit = dbToGain(thresholdDb);
  const runs: FrameRange[] = [];
  let open: number | null = null;
  for (let from = 0; from < length; from += size) {
    const to = Math.min(length, from + size);
    let loudest = 0;
    for (const channel of audio.channels) {
      let sum = 0;
      for (let index = from; index < to; index += 1) {
        const value = channel[index] ?? 0;
        if (value === value) sum += value * value;
      }
      loudest = Math.max(loudest, Math.sqrt(sum / (to - from)));
    }
    if (loudest <= limit) {
      open ??= from;
    } else if (open !== null) {
      runs.push({ start: open, end: from });
      open = null;
    }
  }
  if (open !== null) runs.push({ start: open, end: length });
  return runs;
}

/** The ranges to delete, from the silent runs and the options. Sorted, never overlapping. */
export function silenceCuts(
  runs: readonly FrameRange[],
  length: number,
  sampleRate: number,
  { minSilence, keep, scope }: Omit<SilenceOptions, 'thresholdDb'>,
): FrameRange[] {
  const minFrames = Math.round(minSilence * sampleRate);
  const keepFrames = Math.round(keep * sampleRate);
  const cuts: FrameRange[] = [];
  for (const run of runs) {
    if (run.start === 0 || run.end === length) {
      cuts.push(run);
      continue;
    }
    if (scope !== 'all' || run.end - run.start < minFrames) continue;
    const head = Math.floor(keepFrames / 2);
    const start = run.start + head;
    const end = run.end - (keepFrames - head);
    if (end > start) cuts.push({ start, end });
  }
  return cuts;
}

export type SilenceResult = {
  audio: AudioData;
  /** Seconds taken out in all. */
  removedSeconds: number;
  /** Places something was taken out, the start and end included. */
  cuts: number;
};

/**
 * Removes the silence at the start and end, and with scope 'all' shortens
 * every pause of at least `minSilence` seconds inside to `keep` seconds. Each
 * join gets a 3 ms fade on both sides. Throws when the whole file is silent at
 * this threshold, or when nothing matched.
 */
export function removeSilence(audio: AudioData, options: SilenceOptions): SilenceResult {
  const { thresholdDb, minSilence, keep } = options;
  if (
    !(thresholdDb >= MIN_SILENCE_DB && thresholdDb <= 0) ||
    !(minSilence >= 0 && minSilence <= MAX_SILENCE_SECONDS) ||
    !(keep >= 0 && keep <= MAX_SILENCE_SECONDS)
  ) {
    throw new ToolError(s.badSilence);
  }
  const length = frameCount(audio);
  const runs = findSilence(audio, thresholdDb);
  const first = runs[0];
  if (length === 0 || (first && first.start === 0 && first.end === length)) {
    throw new ToolError(s.allSilent(String(thresholdDb)));
  }
  const cuts = silenceCuts(runs, length, audio.sampleRate, options);
  if (cuts.length === 0) throw new ToolError(s.noSilence, { detail: s.noSilenceDetail });

  const kept: FrameRange[] = [];
  let from = 0;
  for (const cut of cuts) {
    if (cut.start > from) kept.push({ start: from, end: cut.start });
    from = cut.end;
  }
  if (from < length) kept.push({ start: from, end: length });

  const total = kept.reduce((sum, range) => sum + range.end - range.start, 0);
  const fadeFrames = Math.max(1, Math.round(audio.sampleRate * SPLICE_FADE_SECONDS));
  const channels = audio.channels.map((source) => {
    const out = new Float32Array(total);
    let offset = 0;
    kept.forEach((range) => {
      const piece = source.subarray(range.start, range.end);
      out.set(piece, offset);
      const fade = Math.min(fadeFrames, Math.floor(piece.length / 2));
      // A join inside the file, not the file's own start or end.
      if (range.start > 0) {
        for (let k = 0; k < fade; k += 1) out[offset + k] = (piece[k] ?? 0) * (k / fade);
      }
      if (range.end < length) {
        const last = offset + piece.length - 1;
        for (let k = 0; k < fade; k += 1) {
          out[last - k] = (out[last - k] ?? 0) * (k / fade);
        }
      }
      offset += piece.length;
    });
    return out;
  });

  return {
    audio: { sampleRate: audio.sampleRate, channels },
    removedSeconds: (length - total) / audio.sampleRate,
    cuts: cuts.length,
  };
}
