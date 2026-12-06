import { checkBudget, toMono, toStereo, type AudioData } from '@/engines/audio-buffer';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** The rate every Opus stream decodes at, and the one granule positions count in. */
export const OPUS_RATE = 48_000;

/**
 * Input rates the tool encodes at as they are; anything else is resampled to 48 kHz. Opus also
 * takes 24, 16, 12 and 8 kHz, but Chromium's encoder then reports its pre-skip in samples at that
 * rate where the file needs samples at 48 kHz, which would shift the audio by a few milliseconds
 * (4.3 ms at 16 kHz). At 48 kHz the two units are the same, whatever the encoder.
 */
export const OPUS_INPUT_RATES = [48_000] as const;

/**
 * Silence added after the audio so the encoder hands back every real sample (it holds a few
 * milliseconds back). The Ogg end position trims it off again.
 */
export const FLUSH_SECONDS = 0.02;

/** The rate to encode at: the audio's own when Opus takes it and the browser can, else 48 kHz. */
export function encodeRate(decodedRate: number, supported: readonly number[]): number {
  const usable = (OPUS_INPUT_RATES as readonly number[]).includes(decodedRate);
  return usable && supported.includes(decodedRate) ? decodedRate : OPUS_RATE;
}

const MINUS_3DB = Math.SQRT1_2;

/**
 * Two channels from more. Quad and 5.1 are mixed with the weights the Web Audio specification
 * uses to mix speakers down (in its channel order: L, R, C, LFE, SL, SR; the LFE is left out),
 * 5.1 scaled down by the sum of its weights so it cannot pass full scale. 7.1 is 5.1
 * with a second surround pair (L, R, C, LFE, then two left/right pairs in either order), mixed
 * like the first, so a film's centre dialogue is kept. Other layouts are not standard enough to
 * guess at, so their first two channels, front left and right in every common layout, are kept.
 */
export function downmixToStereo(channels: readonly Float32Array[]): Float32Array[] {
  const [l, r] = channels;
  if (!l || !r) throw new Error(code`downmixToStereo needs two or more channels`);
  if (channels.length === 2) return [l, r];
  const length = l.length;
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  if (channels.length === 4) {
    const sl = channels[2] ?? new Float32Array(length);
    const sr = channels[3] ?? new Float32Array(length);
    for (let i = 0; i < length; i += 1) {
      left[i] = 0.5 * ((l[i] ?? 0) + (sl[i] ?? 0));
      right[i] = 0.5 * ((r[i] ?? 0) + (sr[i] ?? 0));
    }
  } else if (channels.length === 6 || channels.length === 8) {
    const silent = new Float32Array(length);
    const c = channels[2] ?? silent;
    const sl = channels[4] ?? silent;
    const sr = channels[5] ?? silent;
    const bl = channels[6] ?? silent;
    const br = channels[7] ?? silent;
    // Divided by the sum of the weights, so that channels at full scale together stay within it
    // instead of reaching 2.4 times full scale and clipping in every player.
    const norm = 1 / (1 + MINUS_3DB * (channels.length === 8 ? 3 : 2));
    for (let i = 0; i < length; i += 1) {
      left[i] = ((l[i] ?? 0) + MINUS_3DB * ((c[i] ?? 0) + (sl[i] ?? 0) + (bl[i] ?? 0))) * norm;
      right[i] = ((r[i] ?? 0) + MINUS_3DB * ((c[i] ?? 0) + (sr[i] ?? 0) + (br[i] ?? 0))) * norm;
    }
  } else {
    left.set(l);
    right.set(r);
  }
  return [left, right];
}

/** The audio in the one or two channels the options ask for (Opus files here hold no more). */
export function mixChannels(audio: AudioData, mode: Options['channels']): AudioData {
  const { sampleRate } = audio;
  const stereo =
    audio.channels.length > 2 ? { sampleRate, channels: downmixToStereo(audio.channels) } : audio;
  if (mode === 'mono') return stereo.channels.length === 1 ? stereo : toMono(stereo);
  if (mode === 'stereo') return stereo.channels.length === 2 ? stereo : toStereo(stereo);
  return stereo;
}

/** Samples at 48 kHz that `frames` at `rate` last. */
export const samplesAt48 = (frames: number, rate: number): number =>
  Math.round((frames * OPUS_RATE) / rate);

/**
 * Refuses audio that, at the rate it is encoded at, would be over the memory budget the decoder
 * holds to. Resampling makes a second copy of the samples, up to six times as many (8 to 48 kHz),
 * so a file the decoder accepted could otherwise exhaust the tab's memory.
 */
export function checkEncodeBudget(
  frames: number,
  fromRate: number,
  toRate: number,
  channels: number,
): void {
  checkBudget(Math.ceil((frames * toRate) / fromRate) * channels);
}

export type EncodeSettings = {
  bitrate: number;
  channels: Options['channels'];
  container: Options['container'];
  /** The Ogg stream's serial number. */
  serial: number;
};

export function settingsFrom(options: Options, serial: number): EncodeSettings {
  return {
    bitrate: Number(options.bitrate) * 1000,
    channels: options.channels,
    container: options.container,
    serial: serial >>> 0,
  };
}

/** The sample rate in a WAV file's header, or null if the bytes do not start a WAV file. */
export function wavRate(bytes: Uint8Array): number | null {
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.length < 12 || tag(0) !== code`RIFF` || tag(8) !== code`WAVE`) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 12;
  while (at + 8 <= bytes.length) {
    const size = view.getUint32(at + 4, true);
    if (tag(at) === code`fmt ` && at + 16 <= bytes.length) {
      const rate = view.getUint32(at + 12, true);
      return rate > 0 ? rate : null;
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

/** "44100" -> "44.1 kHz". */
export const kilohertz = (rate: number): string => s.kilohertz(String(rate / 1000));

/** What happens to a file at this decoded rate, for the line under its name. */
export function rateNote(rate: number, supported: readonly number[]): string {
  return encodeRate(rate, supported) === rate
    ? s.rateKept(kilohertz(rate))
    : s.rateResampled(kilohertz(rate));
}

/**
 * "song.mp3" -> "song.opus" (or .webm). A file that already had that extension gets a suffix,
 * so the result is not mistaken for the original.
 */
export function outputName(name: string, container: Options['container']): string {
  const base = baseName(name) || code`audio`;
  const extension = container === 'ogg' ? code`opus` : code`webm`;
  return name.toLowerCase().endsWith(`.${extension}`)
    ? code`${base}-converted.${extension}`
    : code`${base}.${extension}`;
}

export const mimeOf = (container: Options['container']): string =>
  container === 'ogg' ? code`audio/ogg` : code`audio/webm`;
