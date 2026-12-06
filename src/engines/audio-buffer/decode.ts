import { ToolError, throwIfAborted } from '@/lib/errors';
import { checkBudget, checkDuration } from './budget';
import { MAX_RATE, MIN_RATE, type AudioData } from './dsp';
import { sniffSampleRate } from './sniff';
import { s } from './strings';
import { decodeWav } from './wav';

/** The rate used when a file's own rate cannot be read from its headers. */
export const FALLBACK_RATE = 48_000;

type OfflineContextClass = new (
  channels: number,
  length: number,
  sampleRate: number,
) => BaseAudioContext;

/** The browser's offline audio context, including Safari's older prefixed one. */
function offlineContextClass(): OfflineContextClass | null {
  const scope = globalThis as typeof globalThis & {
    OfflineAudioContext?: OfflineContextClass;
    webkitOfflineAudioContext?: OfflineContextClass;
  };
  return scope.OfflineAudioContext ?? scope.webkitOfflineAudioContext ?? null;
}

function createContext(Context: OfflineContextClass, sampleRate: number): BaseAudioContext {
  try {
    return new Context(1, 1, sampleRate);
  } catch {
    // Older Safari accepts only a narrow range of rates. The result is
    // resampled afterwards if a particular rate was asked for.
    return new Context(1, 1, 44_100);
  }
}

/**
 * Old Safari offers decodeAudioData only with callbacks; current browsers
 * return a promise as well. Whichever answers first settles this one.
 */
function decodeWith(context: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const result = context.decodeAudioData(data, resolve, reject) as
      Promise<AudioBuffer> | undefined;
    if (result && typeof result.then === 'function') result.then(resolve, reject);
  });
}

export type DecodeOptions = {
  /**
   * Decode at this rate (the browser resamples). Left out, the file's own
   * rate is used when it can be read, else FALLBACK_RATE.
   */
  sampleRate?: number;
  /** Seconds, if known beforehand: lets a file far over the budget be refused before decoding. */
  expectedSeconds?: number;
  signal?: AbortSignal;
};

/**
 * Decodes an audio file, or the soundtrack of a video, to Float32 channels.
 * Uncompressed WAV is read directly and exactly, at its own rate; everything
 * else goes through the browser's decoder, so which formats work depends on
 * the browser. Throws ToolError for anything that cannot be decoded and for
 * audio over the memory budget.
 */
export async function decodeAudio(blob: Blob, options: DecodeOptions = {}): Promise<AudioData> {
  const { signal } = options;
  const requested =
    options.sampleRate !== undefined &&
    options.sampleRate >= MIN_RATE &&
    options.sampleRate <= MAX_RATE
      ? options.sampleRate
      : undefined;
  const buffer = await blob.arrayBuffer();
  throwIfAborted(signal);
  const bytes = new Uint8Array(buffer);

  const wav = decodeWav(bytes);
  if (wav) {
    if (wav.channels[0]?.length === 0) throw new ToolError(s.noAudio);
    return wav;
  }

  const Context = offlineContextClass();
  if (!Context) throw new ToolError(s.noWebAudio);
  const rate = requested ?? sniffSampleRate(bytes) ?? FALLBACK_RATE;
  // The channel count is unknown until decoded, so only refuse up front what
  // would be too long even in mono; the exact check follows the decode.
  if (options.expectedSeconds !== undefined) checkDuration(options.expectedSeconds, rate, 1);
  let decoded: AudioBuffer;
  try {
    // decodeAudioData takes ownership of the buffer it is given.
    decoded = await decodeWith(createContext(Context, rate), buffer);
  } catch (error) {
    throwIfAborted(signal);
    throw new ToolError(s.cannotDecode, { detail: s.cannotDecodeDetail, cause: error });
  }
  throwIfAborted(signal);
  if (decoded.length === 0 || decoded.numberOfChannels === 0) throw new ToolError(s.noAudio);
  checkBudget(decoded.length * decoded.numberOfChannels);
  const channels: Float32Array[] = [];
  for (let index = 0; index < decoded.numberOfChannels; index += 1) {
    // A copy the caller owns outright, so it can be handed to a worker.
    channels.push(decoded.getChannelData(index).slice());
  }
  return { sampleRate: decoded.sampleRate, channels };
}

const PROBE_TIMEOUT_MS = 5000;

/**
 * Asks the browser for the length of a media file without decoding it.
 * Resolves undefined when the browser cannot tell.
 */
export function probeDuration(file: Blob & { type: string }): Promise<number | undefined> {
  if (typeof document === 'undefined') return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const media = document.createElement(file.type.startsWith('video/') ? 'video' : 'audio');
    let settled = false;
    // Some browsers (notably on iOS) may never load metadata for a detached
    // element; the duration is only a hint, so do not wait for it forever.
    const timer = setTimeout(() => finish(undefined), PROBE_TIMEOUT_MS);
    const finish = (value: number | undefined) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      media.onloadedmetadata = null;
      media.onerror = null;
      media.removeAttribute('src');
      URL.revokeObjectURL(url);
      resolve(value);
    };
    media.preload = 'metadata';
    media.onloadedmetadata = () =>
      finish(Number.isFinite(media.duration) && media.duration > 0 ? media.duration : undefined);
    media.onerror = () => finish(undefined);
    media.src = url;
  });
}
