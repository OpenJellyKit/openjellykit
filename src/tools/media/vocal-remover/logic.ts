import { dbToGain, encodeWav, normalize, peak, type AudioData } from '@/engines/audio-buffer';
import { BUTTERWORTH_4_Q, designBands, filterChannel } from '@/engines/audio-filters';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type RemoveOptions = Pick<Options, 'strength' | 'keepBass' | 'bassHz' | 'output' | 'louder'>;

/** Below this peak the result is treated as silence. About -100 dBFS. */
export const SILENCE = 1e-5;
/**
 * A side signal this far below the louder channel is treated as none: what a
 * mono recording picks up from lossy stereo encoding, not a stereo mix. Raising
 * it would only make the noise loud.
 */
export const MIN_SIDE_DB = -60;
/** Where the louder option puts the peak. */
export const LOUDER_PEAK_DB = -1;

/**
 * Takes out what the two sides share (the centre, where lead vocals are
 * usually mixed) by subtracting one channel from the other.
 *
 * With mid M = (L + R) / 2 and side S = (L - R) / 2, the centre-free signal is
 * S on the left and S (mono) or -S (wide) on the right. With `keepBass`, the
 * part of M below `bassHz` (a 24 dB per octave low pass) is added back to
 * both. `strength` mixes the original back in: 100 % is the centre-free
 * signal alone. Only the first two channels are used; the result is stereo.
 */
export function removeVocals(audio: AudioData, options: RemoveOptions): AudioData {
  const [left, right] = audio.channels;
  if (!left || !right) throw new ToolError(s.oneChannel);
  if (left.length > 0 && identical(left, right)) throw new ToolError(s.identical);

  const length = left.length;
  const mid = new Float32Array(length);
  const side = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const l = left[index] ?? 0;
    const r = right[index] ?? 0;
    mid[index] = (l + r) / 2;
    side[index] = (l - r) / 2;
  }
  const inputPeak = peak({ sampleRate: audio.sampleRate, channels: [left, right] });
  const sidePeak = peak({ sampleRate: audio.sampleRate, channels: [side] });
  if (length > 0 && sidePeak < inputPeak * dbToGain(MIN_SIDE_DB)) {
    throw new ToolError(s.nothingLeft);
  }
  const bass = options.keepBass
    ? filterChannel(
        mid,
        designBands(
          BUTTERWORTH_4_Q.map((q) => ({ kind: 'lowpass' as const, frequency: options.bassHz, q })),
          audio.sampleRate,
        ),
      )
    : null;

  const amount = Math.min(1, Math.max(0, options.strength / 100));
  const keep = 1 - amount;
  const sign = options.output === 'wide' ? -1 : 1;
  const outLeft = new Float32Array(length);
  const outRight = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const low = bass ? (bass[index] ?? 0) : 0;
    const sideValue = side[index] ?? 0;
    outLeft[index] = keep * (left[index] ?? 0) + amount * (sideValue + low);
    outRight[index] = keep * (right[index] ?? 0) + amount * (sign * sideValue + low);
  }
  const result: AudioData = { sampleRate: audio.sampleRate, channels: [outLeft, outRight] };
  if (length > 0 && peak(result) < SILENCE) throw new ToolError(s.nothingLeft);
  return options.louder && length > 0 ? normalize(result, LOUDER_PEAK_DB).audio : result;
}

/** True when the two channels hold the same samples (a mono recording saved as stereo). */
function identical(left: Float32Array, right: Float32Array): boolean {
  for (let index = 0; index < left.length; index += 1) {
    if (Math.abs((left[index] ?? 0) - (right[index] ?? 0)) > SILENCE) return false;
  }
  return true;
}

export function renderVocalRemoved(
  audio: AudioData,
  options: RemoveOptions,
  bitDepth: Options['bitDepth'],
): Uint8Array {
  const result = removeVocals(audio, options);
  return encodeWav(result.channels, result.sampleRate, { bitDepth });
}

export function outputName(name: string): string {
  return code`${baseName(name) || 'audio'}-karaoke.wav`;
}
