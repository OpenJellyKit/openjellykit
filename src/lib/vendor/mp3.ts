/**
 * MP3 encoding with LAME, self-hosted.
 *
 *   import { encodeMp3 } from '@/lib/vendor/mp3';
 *
 *   const mp3 = await encodeMp3({
 *     channels: [left, right],   // Float32Array per channel, -1 to 1 (an AudioBuffer's channel data)
 *     sampleRate: 44100,
 *     bitrateKbps: 192,          // constant bitrate; or `quality: 0` (best) to `9` for variable
 *     signal,
 *     onProgress: (fraction) => progress(fraction),
 *   });
 *
 * The result is a whole MP3 file: a tag frame that gives players its exact
 * length, then the audio, with no ID3 tag (add one with browser-id3-writer).
 * MP3 holds one or two channels at 8 to 48 kHz; other rates are resampled to
 * the nearest (`mp3Settings` says what a file will get), and a bitrate the
 * rate does not allow becomes the nearest one it does.
 *
 * Every job runs in a worker of its own, one at a time, and the worker is
 * ended when the job is: that frees the encoder's memory, and is how a job is
 * cancelled. The samples go to the worker a block at a time, so a long
 * recording is never copied whole. Expected failures are `ToolError`s. The
 * first job downloads the encoder, about 130 KB.
 *
 * LAME is under the GNU LGPL. It is served as its own unmodified file and
 * loaded by URL in the worker; never import its npm package (a test and the
 * build both fail if anything does).
 */
import { abortError, ToolError } from '../errors';
import { ENGINE_DOWNLOAD_KB, engineUnavailable } from './engine-size';
import type { LameSettings } from './mp3-engine';
import { mp3Bitrate, mp3SampleRate } from './mp3-format';
import { BLOCK_SAMPLES, type Mp3WorkerMessage, type Mp3WorkerRequest } from './mp3-protocol';
import { absoluteVendorUrl, vendorUrls } from './urls';
import { s } from '@/strings/vendor/mp3';

export { MP3_SAMPLE_RATES, mp3Bitrates } from './mp3-format';

export type EncodeMp3Options = {
  /** One array per channel, each as long as the others; one or two channels. */
  channels: readonly Float32Array[];
  /** Samples per second of `channels`. */
  sampleRate: number;
  signal?: AbortSignal;
  /** 0 to 1, as the samples are encoded. */
  onProgress?: (fraction: number) => void;
} & (
  | { /** Constant bitrate, in kbps. */ bitrateKbps: number; quality?: undefined }
  | {
      /** LAME's variable bitrate scale: 0 is best, 9 smallest. */ quality: number;
      bitrateKbps?: undefined;
    }
);

export type Mp3Settings = {
  /** The sample rate the MP3 will have. */
  sampleRate: number;
  /** The bitrate it will have, for a constant bitrate. */
  bitrateKbps?: number;
};

/** What an MP3 made with these options will be: its sample rate and bitrate. */
export function mp3Settings(options: { sampleRate: number; bitrateKbps?: number }): Mp3Settings {
  const sampleRate = mp3SampleRate(options.sampleRate);
  return options.bitrateKbps === undefined
    ? { sampleRate }
    : { sampleRate, bitrateKbps: mp3Bitrate(sampleRate, options.bitrateKbps) };
}

/** Checks the options and turns them into the encoder's settings. Throws ToolErrors. */
export function lameSettings(options: EncodeMp3Options): LameSettings {
  const { channels, sampleRate, bitrateKbps, quality } = options;
  if (channels.length > 2) {
    throw new ToolError(s.tooManyChannels(channels.length), { detail: s.tooManyChannelsDetail });
  }
  const length = channels[0]?.length ?? 0;
  if (length === 0) throw new ToolError(s.noAudio, { detail: s.noAudioDetail });
  if (channels.some((channel) => channel.length !== length)) throw new ToolError(s.unevenChannels);
  if (!Number.isFinite(sampleRate) || sampleRate < 1000 || sampleRate > 768000) {
    throw new ToolError(s.badSampleRate(sampleRate));
  }
  if ((bitrateKbps === undefined) === (quality === undefined)) throw new ToolError(s.badSetting);
  const base = {
    channels: channels.length as 1 | 2,
    inputSampleRate: Math.round(sampleRate),
    outputSampleRate: mp3SampleRate(Math.round(sampleRate)),
  };
  if (quality !== undefined) {
    if (!Number.isFinite(quality) || quality < 0 || quality > 9) {
      throw new ToolError(s.badQuality(quality));
    }
    return { ...base, quality };
  }
  if (!Number.isFinite(bitrateKbps) || bitrateKbps! <= 0) {
    throw new ToolError(s.badBitrate(bitrateKbps!));
  }
  return { ...base, bitrateKbps: mp3Bitrate(base.outputSampleRate, bitrateKbps!) };
}

/** Jobs wait for the one before them: each may need as much memory as the browser allows. */
let queue: Promise<unknown> = Promise.resolve();

export function encodeMp3(options: EncodeMp3Options): Promise<Uint8Array> {
  const { signal } = options;
  if (signal?.aborted) return Promise.reject(abortError());
  let settings: LameSettings;
  try {
    settings = lameSettings(options);
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }

  const turn = queue.then(() => {
    if (signal?.aborted) throw abortError();
    return runInWorker(settings, options);
  });
  queue = turn.catch(() => undefined);

  if (!signal) return turn;
  // A job still waiting its turn is given up at once, not when its turn comes.
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    turn.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

function failure(message: Extract<Mp3WorkerMessage, { type: 'failed' }>): ToolError {
  if (message.kind === 'start') {
    return engineUnavailable(
      s.offlineFirstRun(ENGINE_DOWNLOAD_KB.mp3),
      () => new ToolError(s.startFailed, { detail: s.startFailedDetail(message.reason) }),
      message.reason,
    );
  }
  if (message.kind === 'memory')
    return new ToolError(s.outOfMemory, { detail: s.outOfMemoryDetail });
  return new ToolError(s.failed, { detail: s.failedDetail(message.code) });
}

function runInWorker(settings: LameSettings, options: EncodeMp3Options): Promise<Uint8Array> {
  const { channels, signal, onProgress } = options;
  const total = channels[0]!.length;
  let worker: Worker;
  try {
    worker = new Worker(new URL('./mp3.worker.ts', import.meta.url), { type: 'module' });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    return Promise.reject(
      engineUnavailable(
        s.offlineFirstRun(ENGINE_DOWNLOAD_KB.mp3),
        () => new ToolError(s.startFailed, { detail: s.startFailedDetail(reason), cause }),
        cause,
      ),
    );
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    let sent = 0;
    let settled = false;
    const finish = (outcome: () => void) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      signal?.removeEventListener('abort', onAbort);
      outcome();
    };
    const onAbort = () => finish(() => reject(abortError()));
    signal?.addEventListener('abort', onAbort, { once: true });

    const send = (request: Mp3WorkerRequest, transfer: Transferable[] = []) =>
      worker.postMessage(request, transfer);
    /** Sends the next block, a copy of it: the caller's arrays are left alone. */
    const sendBlock = () => {
      if (sent >= total) return;
      const end = Math.min(total, sent + BLOCK_SAMPLES);
      const samples = channels.map((channel) => channel.slice(sent, end));
      sent = end;
      send(
        { type: 'block', samples },
        samples.map((block) => block.buffer),
      );
      if (sent >= total) send({ type: 'end' });
    };

    worker.onmessage = (event: MessageEvent<Mp3WorkerMessage>) => {
      const message = event.data;
      if (message.type === 'ready') {
        // Two blocks in flight: the worker always has the next one waiting.
        sendBlock();
        sendBlock();
      } else if (message.type === 'encoded') {
        onProgress?.(message.samples / total);
        sendBlock();
      } else if (message.type === 'done') {
        finish(() => resolve(message.mp3));
      } else {
        finish(() => reject(failure(message)));
      }
    };
    // The worker script itself failed to load or run.
    worker.onerror = (event) => {
      event.preventDefault();
      finish(() =>
        reject(
          engineUnavailable(
            s.offlineFirstRun(ENGINE_DOWNLOAD_KB.mp3),
            () => new ToolError(s.startFailed, { detail: event.message || s.workerStopped }),
            event,
          ),
        ),
      );
    };
    worker.onmessageerror = () =>
      finish(() => reject(new ToolError(s.failed, { detail: s.resultLost })));

    send({ type: 'start', wasmUrl: absoluteVendorUrl(vendorUrls.mp3.wasm), settings });
  });
}
