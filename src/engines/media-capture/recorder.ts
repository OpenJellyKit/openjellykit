import { ToolError } from '@/lib/errors';
import {
  SNIFF_BYTES,
  containerOf,
  settleFormat,
  type Container,
  type RecordingFormat,
  type RecordingKind,
} from './format';
import { s } from './strings';

/**
 * Time that runs only while recording: pausing stops it, resuming carries on
 * from where it was. Pure, with the current time passed in.
 */
export class ElapsedClock {
  private total = 0;
  private since: number | null = null;

  start(now: number): void {
    this.total = 0;
    this.since = now;
  }

  pause(now: number): void {
    if (this.since === null) return;
    this.total += Math.max(0, now - this.since);
    this.since = null;
  }

  resume(now: number): void {
    if (this.since === null) this.since = now;
  }

  read(now: number): number {
    return this.total + (this.since === null ? 0 : Math.max(0, now - this.since));
  }
}

export type StopReason = 'user' | 'size-limit' | 'time-limit' | 'track-ended' | 'error';
export type RecorderState = 'idle' | 'recording' | 'paused' | 'stopped';

export type Recording = {
  blob: Blob;
  /** The type of `blob`, decided from its bytes. */
  mimeType: string;
  container: Container | null;
  /** File extension without the dot; "bin" when the container is unknown. */
  extension: string;
  /** Time spent recording, pauses left out. */
  durationMs: number;
  bytes: number;
  reason: StopReason;
  /** Set when `reason` is "error": what to tell the person. */
  error?: ToolError;
};

type BlobEventLike = { data: Blob };

/** The parts of MediaRecorder used here, so tests can pass a fake. */
export type MediaRecorderLike = {
  readonly state: 'inactive' | 'recording' | 'paused';
  readonly mimeType: string;
  ondataavailable: ((event: BlobEventLike) => void) | null;
  onstop: (() => void) | null;
  onerror: ((event: unknown) => void) | null;
  start(timeslice?: number): void;
  stop(): void;
  pause?(): void;
  resume?(): void;
};

export type MediaRecorderFactory = (
  stream: MediaStream,
  options: MediaRecorderOptions,
) => MediaRecorderLike;

export type RecorderOptions = {
  kind: RecordingKind;
  /** From pickRecordingFormat. Null or left out lets the browser choose. */
  format?: RecordingFormat | null;
  /** How often the browser hands over data. Also how far past `maxBytes` a recording can run. */
  timesliceMs?: number;
  /**
   * Pass `timesliceMs` even on Safari/WebKit MP4 recordings, where timeslicing is omitted by
   * default to avoid corrupt/fragmented MP4 files.
   */
  forceTimeslice?: boolean;
  /** Stop cleanly, keeping what was recorded, once this many bytes have arrived. */
  maxBytes?: number;
  /** Stop cleanly, keeping what was recorded, after this much recording time. */
  maxMs?: number;
  audioBitsPerSecond?: number;
  videoBitsPerSecond?: number;
  /**
   * Tracks whose ending by itself (the person pressed the browser's "Stop
   * sharing", a device was unplugged) stops the recording. Default: every
   * track of the stream.
   */
  stopWhenEnded?: readonly MediaStreamTrack[];
  /** Called after every change of state and every chunk, for a display to refresh. */
  onChange?: () => void;
  now?: () => number;
  /** Override for `navigator.userAgent`, for tests. */
  userAgent?: string;
  createRecorder?: MediaRecorderFactory;
  timers?: {
    setInterval: (callback: () => void, ms: number) => unknown;
    clearInterval: (handle: unknown) => void;
  };
};

export type RecorderController = {
  readonly state: RecorderState;
  readonly canPause: boolean;
  elapsedMs(): number;
  bytes(): number;
  start(): void;
  pause(): boolean;
  resume(): boolean;
  /** Ends the recording; `done` resolves with it. */
  stop(): void;
  /** Resolves once, when the recording has ended for any reason. Never rejects. */
  readonly done: Promise<Recording>;
};

const TICK_MS = 250;
const DEFAULT_TIMESLICE_MS = 1000;

/**
 * How long to wait for the browser's stop event after asking it to stop.
 * Should it never come, the recording is settled with what has arrived
 * rather than left hanging.
 */
export const STOP_GRACE_MS = 4000;

/**
 * True when `userAgent` is Safari or any iOS/iPadOS WebKit browser (all browsers on iOS use
 * WebKit's MediaRecorder).
 */
export function isWebKitUserAgent(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
): boolean {
  if (!userAgent) return false;
  if (/\b(iPhone|iPad|iPod|CriOS|FxiOS|EdgiOS)\b/i.test(userAgent)) return true;
  return (
    /AppleWebKit\//i.test(userAgent) &&
    !/\b(Chrome|HeadlessChrome|Chromium|Edg|OPR|Android|Firefox)\b/i.test(userAgent)
  );
}

/**
 * Safari/WebKit's MediaRecorder produces corrupt/fragmented MP4 files when started with a
 * `timeslice`. Omit `timeslice` for MP4/M4A/AAC (and empty mimeType, where Safari defaults to MP4)
 * recordings on Safari/WebKit while keeping it for WebM/Chrome/Firefox.
 */
export function shouldOmitTimeslice(mimeType: string, userAgent?: string): boolean {
  if (!isWebKitUserAgent(userAgent)) return false;
  const lower = mimeType.trim().toLowerCase();
  return (
    !lower ||
    lower.includes('mp4') ||
    lower.includes('m4a') ||
    lower.includes('aac') ||
    containerOf(lower) === 'mp4'
  );
}

function browserRecorder(stream: MediaStream, options: MediaRecorderOptions): MediaRecorderLike {
  return new MediaRecorder(stream, options) as unknown as MediaRecorderLike;
}

async function headOf(chunks: readonly Blob[]): Promise<Uint8Array> {
  const first = new Blob(chunks.slice(0, 4)).slice(0, SNIFF_BYTES);
  try {
    return new Uint8Array(await first.arrayBuffer());
  } catch {
    return new Uint8Array();
  }
}

/**
 * Records a stream with MediaRecorder. Collects the chunks, keeps the time
 * (pauses excluded), stops itself at a size or time cap or when a track ends
 * by itself, and resolves `done` with a Blob whose type and extension come
 * from what was recorded. Throws a ToolError if the browser will not start.
 * It never stops the stream's tracks: whoever opened the stream does.
 */
export function createRecorder(stream: MediaStream, options: RecorderOptions): RecorderController {
  const now = options.now ?? (() => performance.now());
  const timers = options.timers ?? {
    setInterval: (callback: () => void, ms: number) => setInterval(callback, ms),
    clearInterval: (handle: unknown) => clearInterval(handle as ReturnType<typeof setInterval>),
  };
  const recorderOptions: MediaRecorderOptions = {};
  if (options.format) recorderOptions.mimeType = options.format.mimeType;
  if (options.audioBitsPerSecond) recorderOptions.audioBitsPerSecond = options.audioBitsPerSecond;
  if (options.videoBitsPerSecond) recorderOptions.videoBitsPerSecond = options.videoBitsPerSecond;

  let recorder: MediaRecorderLike;
  try {
    recorder = (options.createRecorder ?? browserRecorder)(stream, recorderOptions);
  } catch (error) {
    throw new ToolError(s.cannotRecord, { detail: s.cannotRecordHint, cause: error });
  }

  const clock = new ElapsedClock();
  const chunks: Blob[] = [];
  let size = 0;
  let state: RecorderState = 'idle';
  let reason: StopReason = 'user';
  let failure: ToolError | undefined;
  let ticker: unknown = null;
  let resolveDone: (recording: Recording) => void = () => {};
  const done = new Promise<Recording>((resolve) => {
    resolveDone = resolve;
  });
  const endedTracks = options.stopWhenEnded ?? stream.getTracks();

  const changed = () => options.onChange?.();

  const onTrackEnded = () => finish('track-ended');

  function detach() {
    if (ticker !== null) timers.clearInterval(ticker);
    ticker = null;
    for (const track of endedTracks) track.removeEventListener('ended', onTrackEnded);
  }

  function finish(why: StopReason, error?: ToolError) {
    if (state === 'stopped') return;
    if (state === 'idle') {
      state = 'stopped';
      void settle();
      changed();
      return;
    }
    clock.pause(now());
    reason = why;
    failure = error;
    state = 'stopped';
    detach();
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Already stopped by the browser: settle with what arrived.
        void settle();
        changed();
        return;
      }
    }
    // Inactive already (a fatal error, or every track ended) still means the
    // last data and the stop event are on their way: wait for them too.
    stopFallback = setTimeout(() => void settle(), STOP_GRACE_MS);
    changed();
  }

  let settled = false;
  let stopFallback: ReturnType<typeof setTimeout> | null = null;
  async function settle() {
    if (settled) return;
    settled = true;
    if (stopFallback !== null) clearTimeout(stopFallback);
    const head = await headOf(chunks);
    const { container, extension, mimeType } = settleFormat(
      head,
      recorder.mimeType || options.format?.mimeType || '',
      options.kind,
    );
    const blob = new Blob(chunks, { type: mimeType });
    resolveDone({
      blob,
      mimeType,
      container,
      extension,
      durationMs: Math.round(clock.read(now())),
      bytes: blob.size,
      reason,
      ...(failure ? { error: failure } : {}),
    });
  }

  recorder.ondataavailable = (event) => {
    if (!event.data || event.data.size === 0) return;
    chunks.push(event.data);
    size += event.data.size;
    if (options.maxBytes !== undefined && size >= options.maxBytes) finish('size-limit');
    changed();
  };
  recorder.onstop = () => {
    if (state !== 'stopped') {
      // The browser ended it on its own (all tracks gone, for instance).
      clock.pause(now());
      state = 'stopped';
      reason = 'track-ended';
      detach();
    }
    void settle();
    changed();
  };
  recorder.onerror = (event) => {
    finish(
      'error',
      new ToolError(s.recorderFailed, { detail: s.recorderFailedHint, cause: event }),
    );
  };

  let pauseSupported =
    typeof recorder.pause === 'function' && typeof recorder.resume === 'function';
  const recorderState = (): MediaRecorderLike['state'] => recorder.state;

  return {
    get state() {
      return state;
    },
    get canPause() {
      return pauseSupported;
    },
    elapsedMs: () => clock.read(now()),
    bytes: () => size,
    start() {
      if (state !== 'idle') return;
      const effectiveMime = recorder.mimeType || options.format?.mimeType || '';
      const omitTimeslice =
        !options.forceTimeslice && shouldOmitTimeslice(effectiveMime, options.userAgent);
      try {
        if (omitTimeslice) {
          recorder.start();
        } else {
          recorder.start(options.timesliceMs ?? DEFAULT_TIMESLICE_MS);
        }
      } catch (error) {
        throw new ToolError(s.cannotRecord, { detail: s.cannotRecordHint, cause: error });
      }
      state = 'recording';
      clock.start(now());
      for (const track of endedTracks) track.addEventListener('ended', onTrackEnded);
      ticker = timers.setInterval(() => {
        if (options.maxMs !== undefined && clock.read(now()) >= options.maxMs) {
          finish('time-limit');
        }
      }, TICK_MS);
      changed();
    },
    pause() {
      if (!pauseSupported || state !== 'recording' || typeof recorder.pause !== 'function') {
        return false;
      }
      if (recorderState() !== 'recording') return false;
      try {
        recorder.pause();
      } catch {
        // Browsers that expose pause() but refuse it at runtime (older Safari/iOS WebKit) must not
        // corrupt the ongoing recording or elapsed clock; report pause as unsupported instead.
        pauseSupported = false;
        changed();
        return false;
      }
      if (recorderState() !== 'paused') {
        pauseSupported = false;
        changed();
        return false;
      }
      clock.pause(now());
      state = 'paused';
      changed();
      return true;
    },
    resume() {
      if (state !== 'paused' || typeof recorder.resume !== 'function') return false;
      const current = recorderState();
      if (current !== 'paused') {
        if (current === 'recording') {
          clock.resume(now());
          state = 'recording';
          changed();
          return true;
        }
        return false;
      }
      try {
        recorder.resume();
      } catch {
        pauseSupported = false;
        changed();
        return false;
      }
      if (recorderState() !== 'recording') {
        pauseSupported = false;
        changed();
        return false;
      }
      clock.resume(now());
      state = 'recording';
      changed();
      return true;
    },
    stop() {
      finish('user');
    },
    done,
  };
}
