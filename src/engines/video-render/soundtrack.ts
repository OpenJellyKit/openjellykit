/** Fitting a sound track to a video: length, loops, fades, channels and rate. Pure. */
import { fade, resample, type AudioData } from '@/engines/audio-buffer';
import { mixChannels } from '@/engines/video-transcode';

export type FitMode = 'loop' | 'once';

/** A short fade on both sides of every loop join, so the repeat does not click. */
export const LOOP_JOIN_SECONDS = 0.02;

/**
 * The sound cut or repeated to exactly `seconds` (in whole samples). `once` plays it a single
 * time: cut where the video ends, or followed by silence when it is shorter. `loop` repeats it
 * until the video ends, with a short fade at each join. Where the sound is cut at the end (by
 * `once` or by the last loop), the last `fadeOut` seconds fade to silence.
 */
export function fitSoundtrack(
  audio: AudioData,
  seconds: number,
  options: { mode: FitMode; fadeOut: number },
): AudioData {
  const rate = audio.sampleRate;
  const total = Math.max(0, Math.round(seconds * rate));
  const source = audio.channels[0]?.length ?? 0;
  const channels = audio.channels.map(() => new Float32Array(total));
  if (source === 0 || total === 0) return { sampleRate: rate, channels };

  const join = options.mode === 'loop' && source < total ? Math.round(LOOP_JOIN_SECONDS * rate) : 0;
  const piece =
    join > 0 ? fade(audio, { fadeIn: join / rate, fadeOut: join / rate, curve: 'linear' }) : audio;
  let at = 0;
  let cut = false;
  do {
    const length = Math.min(source, total - at);
    piece.channels.forEach((channel, c) => {
      const into = channels[c] as Float32Array;
      into.set(channel.subarray(0, length), at);
    });
    if (length < source) cut = true;
    at += length;
  } while (options.mode === 'loop' && at < total);
  // The first loop starts the video and need not fade in; the last one ends with it.
  if (join > 0) {
    const first = Math.min(join, total);
    piece.channels.forEach((_, c) => {
      const into = channels[c] as Float32Array;
      const original = audio.channels[c] as Float32Array;
      into.set(original.subarray(0, first), 0);
    });
  }
  const fitted = { sampleRate: rate, channels };
  if (!cut || options.fadeOut <= 0) return fitted;
  return fade(fitted, { fadeIn: 0, fadeOut: Math.min(options.fadeOut, seconds), curve: 'linear' });
}

/**
 * At most two channels: mono stays mono, stereo stays stereo, more are mixed down to stereo
 * (front left and right, centre and surrounds at -3 dB on both sides, the low-frequency channel
 * left out, then scaled so a full-scale signal on every channel stays in range).
 */
export function toTwoChannels(audio: AudioData): AudioData {
  if (audio.channels.length <= 2) return audio;
  return { sampleRate: audio.sampleRate, channels: mixChannels(audio.channels, 2) };
}

/** The sound as an encoder takes it: at most two channels, at `sampleRate`. */
export function prepareSound(audio: AudioData, sampleRate: number): AudioData {
  const two = toTwoChannels(audio);
  return two.sampleRate === sampleRate ? two : resample(two, sampleRate);
}

/** Planar samples to the encoder in pieces of `frames`, so no piece holds the whole track. */
export function* soundPieces(
  audio: AudioData,
  frames: number,
): Generator<{ offset: number; planes: Float32Array[] }> {
  const length = audio.channels[0]?.length ?? 0;
  for (let offset = 0; offset < length; offset += frames) {
    const end = Math.min(length, offset + frames);
    yield { offset, planes: audio.channels.map((channel) => channel.subarray(offset, end)) };
  }
}
