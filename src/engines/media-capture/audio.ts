/**
 * Web Audio for capture: a level meter that shows the microphone is working
 * before anything is recorded, and a mixer that turns several audio sources
 * into the one track a recording can hold. The maths is pure and tested in
 * Node; the nodes need a browser.
 */
import type { WavBitDepth } from '@/engines/audio-buffer';
import { s } from './strings';

/** The quietest level reported, in dBFS. Digital silence reads as this rather than minus infinity. */
export const SILENCE_DB = -100;

/** Root mean square of a block of samples. 0 for an empty block. */
export function rmsOf(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const value = samples[i] ?? 0;
    sum += value * value;
  }
  return Math.sqrt(sum / samples.length);
}

/** Largest absolute sample in a block. */
export function peakOf(samples: ArrayLike<number>): number {
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const value = Math.abs(samples[i] ?? 0);
    if (value > peak) peak = value;
  }
  return peak;
}

/** An amplitude (1 = full scale) in decibels relative to full scale, floored at SILENCE_DB. */
export function toDbfs(amplitude: number): number {
  if (!(amplitude > 0) || !Number.isFinite(amplitude)) return SILENCE_DB;
  return Math.max(SILENCE_DB, 20 * Math.log10(amplitude));
}

/** Where a level sits on a meter running from `floorDb` (empty) to 0 dBFS (full), from 0 to 1. */
export function meterFraction(db: number, floorDb = -60): number {
  if (!Number.isFinite(db) || db <= floorDb) return 0;
  if (db >= 0) return 1;
  return (db - floorDb) / -floorDb;
}

/** How long a live input may deliver nothing but digital silence before a page says so. */
export const NO_SOUND_MS = 2500;

/** What a page shows while a live input delivers only digital silence. */
export const NO_SOUND_NOTICE = { message: s.noSound, hint: s.noSoundHint } as const;

/**
 * Notices an input that delivers nothing but exact zeros. A real microphone,
 * even in a quiet room, never does; a muted one may, and so does an audio
 * clock the browser has not started (some wait for a tap on the page). Pure:
 * time is passed in, in milliseconds.
 */
export class SilenceWatch {
  private since: number | null = null;

  constructor(private readonly afterMs: number = NO_SOUND_MS) {}

  /** Feeds one block's level in dBFS; true while the input has been silent for `afterMs` or more. */
  push(levelDb: number, now: number): boolean {
    if (levelDb > SILENCE_DB) {
      this.since = null;
      return false;
    }
    this.since ??= now;
    return now - this.since >= this.afterMs;
  }

  reset(): void {
    this.since = null;
  }
}

/** Byte time-domain data (128 = zero) as samples from -1 to 1, for browsers without the float call. */
export function bytesToSamples(bytes: ArrayLike<number>, into: Float32Array): Float32Array {
  for (let i = 0; i < into.length && i < bytes.length; i += 1) {
    into[i] = ((bytes[i] ?? 128) - 128) / 128;
  }
  return into;
}

type AudioContextClass = new () => AudioContext;

function audioContextClass(): AudioContextClass | undefined {
  const scope = globalThis as {
    AudioContext?: AudioContextClass;
    webkitAudioContext?: AudioContextClass;
  };
  return scope.AudioContext ?? scope.webkitAudioContext;
}

function isContextSuspended(context: AudioContext): boolean {
  const state = context.state as string | undefined;
  return state === 'suspended' || state === 'interrupted';
}

function gestureEventTarget(): EventTarget | null {
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    return window;
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    return document;
  }
  return null;
}

/**
 * Attempts to resume `context`, and while it remains suspended (autoplay policy), attaches passive
 * gesture (`pointerdown` / `touchend` / `keydown`) listeners plus a `statechange` listener so
 * metering recovers automatically on user interaction. Listeners remain attached until the context
 * leaves the suspended state or cleanup is called, so a gesture that fails to unlock does not
 * leave the context permanently stranded.
 */
function attachAutoResume(context: AudioContext): () => void {
  const initialResume = Promise.resolve(context.resume());
  if (!isContextSuspended(context)) {
    void initialResume.catch(() => {});
    return () => {};
  }

  const target = gestureEventTarget();
  let cleaned = false;

  const removeGestureListeners = () => {
    target?.removeEventListener('pointerdown', onGesture, true);
    target?.removeEventListener('touchend', onGesture, true);
    target?.removeEventListener('keydown', onGesture, true);
  };

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    removeGestureListeners();
    context.removeEventListener?.('statechange', onStateChange);
  };

  function onGesture() {
    if (cleaned) return;
    if (!isContextSuspended(context)) {
      cleanup();
      return;
    }
    void Promise.resolve(context.resume())
      .then(() => {
        if (!isContextSuspended(context)) cleanup();
      })
      .catch(() => {});
  }

  function onStateChange() {
    if (!isContextSuspended(context)) cleanup();
  }

  const listenerOptions: AddEventListenerOptions = { capture: true, passive: true };
  target?.addEventListener('pointerdown', onGesture, listenerOptions);
  target?.addEventListener('touchend', onGesture, listenerOptions);
  target?.addEventListener('keydown', onGesture, listenerOptions);
  context.addEventListener?.('statechange', onStateChange);

  void initialResume
    .then(() => {
      if (!isContextSuspended(context)) cleanup();
    })
    .catch(() => {});

  return cleanup;
}

function disconnectSafely(node: { disconnect?: () => void } | null | undefined): void {
  try {
    node?.disconnect?.();
  } catch {
    // Already disconnected or context closed.
  }
}

type AnalyserGraph = {
  context: AudioContext;
  analyser: AnalyserNode;
  resume(): void;
  close(): void;
};

/**
 * Connects `stream -> analyser -> silentGain (gain = 0) -> context.destination` so Safari/iOS
 * WebKit always pulls the audio graph instead of leaving AnalyserNode reads at silence.
 */
function openAnalyserGraph(stream: MediaStream, fftSize: number): AnalyserGraph | null {
  const Context = audioContextClass();
  if (!Context || stream.getAudioTracks().length === 0) return null;
  let context: AudioContext;
  try {
    context = new Context();
  } catch {
    return null;
  }
  let source: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;
  let silentGain: GainNode | null = null;
  try {
    source = context.createMediaStreamSource(stream);
    analyser = context.createAnalyser();
    analyser.fftSize = fftSize;
    source.connect(analyser);
    if (
      typeof context.createGain === 'function' &&
      context.destination &&
      typeof analyser.connect === 'function'
    ) {
      silentGain = context.createGain();
      silentGain.gain.value = 0;
      analyser.connect(silentGain);
      silentGain.connect(context.destination);
    }
  } catch {
    // A throw here would reach the caller after it opened the microphone,
    // leaving it running unseen; a missing meter/tap is the lesser loss.
    disconnectSafely(source);
    disconnectSafely(analyser);
    disconnectSafely(silentGain);
    void context.close().catch(() => {});
    return null;
  }
  const stopAutoResume = attachAutoResume(context);
  return {
    context,
    analyser,
    resume() {
      void context.resume().catch(() => {});
    },
    close() {
      stopAutoResume();
      disconnectSafely(source);
      disconnectSafely(analyser);
      disconnectSafely(silentGain);
      void context.close().catch(() => {});
    },
  };
}

export type Level = { rmsDb: number; peakDb: number };

export type LevelMeter = {
  /** The level of the most recent block of sound. */
  read(): Level;
  /** Starts the audio clock if the browser held it back until a tap. Call from a tap. */
  resume(): void;
  close(): void;
};

/**
 * A meter on the audio of a stream. Returns null where the browser has no
 * Web Audio: the tool still records, it just cannot show a level.
 */
export function createLevelMeter(stream: MediaStream): LevelMeter | null {
  const graph = openAnalyserGraph(stream, 2048);
  if (!graph) return null;
  const { analyser } = graph;
  const samples = new Float32Array(analyser.fftSize);
  const bytes = new Uint8Array(analyser.fftSize);
  return {
    read() {
      if (typeof analyser.getFloatTimeDomainData === 'function') {
        analyser.getFloatTimeDomainData(samples);
      } else {
        analyser.getByteTimeDomainData(bytes);
        bytesToSamples(bytes, samples);
      }
      return { rmsDb: toDbfs(rmsOf(samples)), peakDb: toDbfs(peakOf(samples)) };
    },
    resume: graph.resume,
    close: graph.close,
  };
}

export type AudioTap = {
  /** The audio clock's rate, in hertz: what the samples read are measured against. */
  readonly sampleRate: number;
  /** How many samples each read returns. */
  readonly size: number;
  /**
   * The most recent `size` samples of the stream, from -1 to 1. The same
   * buffer is filled on every call: copy it to keep a frame.
   */
  read(): Float32Array;
  /** Starts the audio clock if the browser held it back until a tap. Call from a tap. */
  resume(): void;
  close(): void;
};

/** The frame sizes an AnalyserNode accepts. */
export const MIN_TAP_SIZE = 32;
export const MAX_TAP_SIZE = 32_768;

/**
 * The raw samples of a stream's audio, for analysis that needs more than a
 * level (a pitch, a spectrum). `size` is a power of two from MIN_TAP_SIZE to
 * MAX_TAP_SIZE. Returns null where the browser has no Web Audio, the stream
 * has no audio track or the audio graph is refused.
 */
export function createAudioTap(stream: MediaStream, { size = 2048 } = {}): AudioTap | null {
  if (
    !Number.isInteger(size) ||
    size < MIN_TAP_SIZE ||
    size > MAX_TAP_SIZE ||
    (size & (size - 1)) !== 0
  ) {
    throw new RangeError('createAudioTap needs a power-of-two size from 32 to 32768');
  }
  const graph = openAnalyserGraph(stream, size);
  if (!graph) return null;
  const { context, analyser } = graph;
  const samples = new Float32Array(size);
  const bytes = new Uint8Array(size);
  return {
    sampleRate: context.sampleRate,
    size,
    read() {
      if (typeof analyser.getFloatTimeDomainData === 'function') {
        analyser.getFloatTimeDomainData(samples);
      } else {
        analyser.getByteTimeDomainData(bytes);
        bytesToSamples(bytes, samples);
      }
      return samples;
    },
    resume: graph.resume,
    close: graph.close,
  };
}

export type MixedStream = {
  stream: MediaStream;
  /** Releases the mixer. The source tracks are left to whoever opened them. */
  close(): void;
};

/**
 * One stream holding the given video tracks and a single audio track: the
 * only audio track when there is one, else every source mixed with Web Audio
 * (a recording keeps only one audio track, so several must be mixed). Where
 * Web Audio is missing, only the first source's audio is kept.
 */
export function combineStreams(
  video: readonly MediaStreamTrack[],
  audioSources: readonly MediaStream[],
): MixedStream {
  const withAudio = audioSources.filter((stream) => stream.getAudioTracks().length > 0);
  const Context = audioContextClass();
  if (withAudio.length <= 1 || !Context) {
    const audio = withAudio[0]?.getAudioTracks().slice(0, 1) ?? [];
    return { stream: new MediaStream([...video, ...audio]), close() {} };
  }
  const context = new Context();
  const sources: MediaStreamAudioSourceNode[] = [];
  let destination: MediaStreamAudioDestinationNode;
  try {
    destination = context.createMediaStreamDestination();
    for (const stream of withAudio) {
      const node = context.createMediaStreamSource(stream);
      node.connect(destination);
      sources.push(node);
    }
  } catch (error) {
    for (const node of sources) node.disconnect();
    void context.close().catch(() => {});
    throw error;
  }
  void context.resume().catch(() => {});
  return {
    stream: new MediaStream([...video, ...destination.stream.getAudioTracks()]),
    close() {
      for (const node of sources) node.disconnect();
      void context.close().catch(() => {});
    },
  };
}

/**
 * A recording as a WAV file: decoded by the browser, written by the
 * audio-buffer engine in its worker. Throws that engine's ToolError when the
 * browser cannot decode what it recorded.
 */
export async function recordingToWav(
  recording: Blob,
  { bitDepth = '16', signal }: { bitDepth?: WavBitDepth; signal?: AbortSignal } = {},
): Promise<Blob> {
  // Loaded on first use, so a page that never converts does not carry the decoder.
  const { processAudioFile } = await import('@/engines/audio-buffer');
  signal?.throwIfAborted();
  const { blob } = await processAudioFile(recording, [], { bitDepth }, { signal });
  return blob;
}
