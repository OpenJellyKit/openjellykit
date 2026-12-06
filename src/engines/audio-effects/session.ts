import {
  MAX_DECODED_BYTES,
  type AudioData,
  type WavBitDepth,
  type WavOutput,
} from '@/engines/audio-buffer';
import { abortError, throwIfAborted, ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import {
  chainOutputShape,
  checkChain,
  type ChainReport,
  type ChainShape,
  type EffectChain,
} from './chain';
import { frames } from './core';
import { s } from './strings';

/** What is known about a loaded file once it is decoded. */
export type SourceFacts = {
  sampleRate: number;
  channels: number;
  frames: number;
  seconds: number;
};

export type RenderedAudio = { wav: Uint8Array; report: ChainReport };

/** What a session needs from the browser; replaced by fakes in tests. */
export type SessionDeps = {
  decode: (file: Blob, signal: AbortSignal | undefined) => Promise<AudioData>;
  /**
   * Runs the chain elsewhere (a worker). With `returnSource` the input comes
   * back in `source`; without it the input may be consumed.
   */
  render: (
    audio: AudioData,
    chain: EffectChain,
    output: WavOutput,
    options: {
      returnSource: boolean;
      signal?: AbortSignal;
      onProgress?: (fraction: number) => void;
    },
  ) => Promise<RenderedAudio & { source?: AudioData }>;
};

export type RenderOptions = {
  bitDepth: WavBitDepth;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
  /** Called when the file has to be decoded (again) before the work starts. */
  onDecoding?: () => void;
};

/** Default length of a preview, in seconds of input. */
export const PREVIEW_SECONDS = 15;

const BYTES_PER_SAMPLE: Record<WavBitDepth, number> = { '16': 2, '24': 3, '32f': 4 };

/** The size of a WAV file holding this much audio, header included. */
export function wavBytes(shape: ChainShape, bitDepth: WavBitDepth): number {
  return 44 + shape.frames * shape.channels * BYTES_PER_SAMPLE[bitDepth];
}

/** Minutes of 48 kHz stereo that fit in the memory budget for one result. */
export const RESULT_BUDGET_MINUTES = Math.floor(MAX_DECODED_BYTES / (4 * 2 * 48_000) / 60);

/**
 * Throws when a result of this shape would not fit in the memory budget that
 * `@/engines/audio-buffer` holds decoded audio to.
 */
export function checkResultBudget(shape: ChainShape, sampleRate: number): void {
  if (shape.frames * shape.channels * 4 > MAX_DECODED_BYTES) {
    const minutes = shape.frames / sampleRate / 60;
    throw new ToolError(
      s.resultTooLong(formatNumber(minutes, 0), formatNumber(RESULT_BUDGET_MINUTES)),
      { detail: s.resultTooLongDetail },
    );
  }
}

/** The part of `audio` from `start` seconds lasting `seconds`, copied. */
export function excerpt(audio: AudioData, start: number, seconds: number): AudioData {
  const length = frames(audio);
  const at = Number.isFinite(start) ? Math.round(start * audio.sampleRate) : 0;
  const from = Math.min(Math.max(0, at), Math.max(0, length - 1));
  const span = Number.isFinite(seconds) ? Math.round(seconds * audio.sampleRate) : 0;
  const to = Math.min(length, from + Math.max(1, span));
  return {
    sampleRate: audio.sampleRate,
    channels: audio.channels.map((channel) => channel.slice(from, to)),
  };
}

/**
 * Holds one decoded file for a tool and renders effect chains from it: a
 * short preview, or the whole file. The audio goes to the worker and comes
 * back, so only one copy is kept between renders; if a render is cancelled
 * (the worker is stopped with the audio in it) the file is decoded again the
 * next time it is needed. Framework-free: a tool calls it from its layout.
 */
export function createEffectSession(deps: SessionDeps, maxSeconds: number) {
  let file: Blob | null = null;
  let audio: AudioData | null = null;
  let facts: SourceFacts | null = null;

  async function source(signal: AbortSignal | undefined, onDecoding?: () => void) {
    if (!file) throw new ToolError(s.noFile);
    if (audio && frames(audio) === facts?.frames) return audio;
    onDecoding?.();
    audio = await deps.decode(file, signal);
    throwIfAborted(signal);
    return audio;
  }

  function planned(chain: EffectChain, input: ChainShape, sampleRate: number): ChainShape {
    checkChain(chain, sampleRate);
    const shape = chainOutputShape(input, sampleRate, chain);
    checkResultBudget(shape, sampleRate);
    return shape;
  }

  return {
    /** Decodes a file and keeps it, replacing any file before it. */
    async load(next: Blob, signal?: AbortSignal): Promise<SourceFacts> {
      file = next;
      audio = null;
      facts = null;
      const decoded = await deps.decode(next, signal);
      throwIfAborted(signal);
      // A newer file arrived while this one was decoding: this result is not wanted.
      if (file !== next) throw abortError();
      const length = frames(decoded);
      const seconds = length / decoded.sampleRate;
      if (seconds > maxSeconds) {
        file = null;
        throw new ToolError(s.sourceTooLong(formatNumber(maxSeconds / 60, 0)));
      }
      audio = decoded;
      facts = {
        sampleRate: decoded.sampleRate,
        channels: decoded.channels.length,
        frames: length,
        seconds,
      };
      return facts;
    },

    get facts(): SourceFacts | null {
      return facts;
    },

    /** The shape the chain makes from the whole file, checked against the budget. */
    plan(chain: EffectChain): ChainShape {
      if (!facts) throw new ToolError(s.noFile);
      return planned(chain, facts, facts.sampleRate);
    },

    /** Renders `seconds` of the file from `start` through the chain. */
    async preview(
      chain: EffectChain,
      start: number,
      options: RenderOptions & { seconds?: number },
    ): Promise<RenderedAudio> {
      const audioNow = await source(options.signal, options.onDecoding);
      const part = excerpt(audioNow, start, options.seconds ?? PREVIEW_SECONDS);
      planned(chain, { frames: frames(part), channels: part.channels.length }, part.sampleRate);
      const { wav, report } = await deps.render(
        part,
        chain,
        { bitDepth: options.bitDepth },
        {
          returnSource: false,
          signal: options.signal,
          onProgress: options.onProgress,
        },
      );
      return { wav, report };
    },

    /** Renders the whole file through the chain. */
    async render(chain: EffectChain, options: RenderOptions): Promise<RenderedAudio> {
      if (!facts) throw new ToolError(s.noFile);
      planned(chain, facts, facts.sampleRate);
      const whole = await source(options.signal, options.onDecoding);
      const owner = file;
      // From here the worker holds the only copy; it comes back with the result.
      audio = null;
      const result = await deps.render(
        whole,
        chain,
        { bitDepth: options.bitDepth },
        {
          returnSource: true,
          signal: options.signal,
          onProgress: options.onProgress,
        },
      );
      if (result.source && file === owner) audio = result.source;
      return { wav: result.wav, report: result.report };
    },

    /** Forgets the file and its audio. */
    clear(): void {
      file = null;
      audio = null;
      facts = null;
    },
  };
}

export type EffectSession = ReturnType<typeof createEffectSession>;
