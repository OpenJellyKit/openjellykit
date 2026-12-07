/**
 * Re-encoding with WebCodecs: decode → transform → encode → sink, for video and for audio, with
 * bounded queues and every frame closed as soon as it is used. Browser only (window or worker).
 */
import {
  changeSpeed,
  checkDuration,
  resample,
  timeStretch,
  type AudioData as PcmAudio,
} from '@/engines/audio-buffer';
import type { ByteSource } from '@/engines/media-container';
import { ToolError } from '@/lib/errors';
import type { TrackSamples } from './demux';
import { LevelChange } from './gain';
import { SampleReader, type DecoderConfigMeta, type Sink } from './mux';
import { DecodeOrder } from './order';
import type { PassShape } from './repeat';
import { s } from './strings';
import {
  AUDIO_PREROLL,
  frameSlots,
  outputTime,
  overlaps,
  presentationTime,
  sampleDuration,
  videoRange,
  audioRange,
} from './timeline';
import type {
  AudioPlan,
  FrameTransform,
  JobReport,
  Plan,
  SourceFacts,
  VideoOverlay,
  VideoPlan,
} from './types';
import { Watchdog, type Clock } from './watchdog';

/** Most chunks waiting in a decoder or encoder before the next is fed: phones run out of frames. */
export const MAX_QUEUE = 4;

/** A frame handed over from the page (the <video> fallback). Times in source seconds. */
export type PageFrame = { bitmap: ImageBitmap; time: number; duration: number };

/** Sound decoded on the page, already cut to the clip, at the plan's sample rate. */
export type PagePcm = { sampleRate: number; channels: Float32Array[] };

type Encode = Extract<VideoPlan, { mode: 'encode' }>;
type AudioEncode = Extract<AudioPlan, { mode: 'encode' }>;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Safety wake-up in case a browser drops a `dequeue` event on error/close or lacks EventTarget. */
const DEQUEUE_FALLBACK_MS = 50;

/** A WebCodecs encoder or decoder whose pending queue can be awaited via `'dequeue'`. */
export type QueueCodec = {
  readonly state?: string;
  readonly encodeQueueSize?: number;
  readonly decodeQueueSize?: number;
  addEventListener?(type: 'dequeue', listener: () => void, options?: { once?: boolean }): void;
  removeEventListener?(type: 'dequeue', listener: () => void): void;
};

function queueSizeOf(codec: QueueCodec): number {
  if (typeof codec.encodeQueueSize === 'number') return codec.encodeQueueSize;
  if (typeof codec.decodeQueueSize === 'number') return codec.decodeQueueSize;
  return 0;
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The operation was aborted.', 'AbortError');
}

/**
 * Waits until `codec`'s pending queue drops below `maxQueue`, using the codec's `'dequeue'` event
 * rather than polling timers. Rejects immediately if `checkFailed()` is truthy or `signal` aborts,
 * and falls back to a bounded safety timer if a browser misses a `'dequeue'` event.
 */
export async function waitForQueue(
  codec: QueueCodec,
  maxQueue: number,
  checkFailed: () => unknown,
  signal?: AbortSignal,
  fallbackMs = DEQUEUE_FALLBACK_MS,
): Promise<void> {
  const throwIfStopped = () => {
    if (signal?.aborted) throw abortReason(signal);
    const error = checkFailed();
    if (error) throw error;
  };

  throwIfStopped();
  while (queueSizeOf(codec) >= maxQueue) {
    if (codec.state === 'closed') {
      throwIfStopped();
      return;
    }
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        clearTimeout(timer);
        codec.removeEventListener?.('dequeue', onWake);
        signal?.removeEventListener('abort', onAbort);
      };
      const onWake = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve();
      };
      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(signal ? abortReason(signal) : new DOMException('Aborted', 'AbortError'));
      };
      const timer = setTimeout(onWake, fallbackMs);
      codec.addEventListener?.('dequeue', onWake, { once: true });
      signal?.addEventListener('abort', onAbort, { once: true });
      if (signal?.aborted) onAbort();
      else if (checkFailed() || queueSizeOf(codec) < maxQueue || codec.state === 'closed') onWake();
    });
    throwIfStopped();
  }
}

/**
 * Waits until `ready()` holds, polling briefly: dequeue events are not in every browser. Returns
 * early once `failed()` is truthy, or after `maxMs`.
 */
export async function until(
  ready: () => boolean,
  failed: () => unknown,
  maxMs = Infinity,
): Promise<void> {
  const started = Date.now();
  while (!ready()) {
    if (failed() || Date.now() - started >= maxMs) return;
    await sleep(1);
  }
}

/** A copy of an encoder's or decoder's bytes (a description), owned by the caller. */
export function bytesOf(source: AllowSharedBufferSource | undefined): Uint8Array | undefined {
  if (!source) return undefined;
  if (source instanceof ArrayBuffer) return new Uint8Array(source.slice(0));
  const view = source as ArrayBufferView;
  return new Uint8Array(
    view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer,
  );
}

export function videoMeta(config: VideoDecoderConfig | undefined): DecoderConfigMeta | undefined {
  if (!config) return undefined;
  return {
    codec: config.codec,
    description: bytesOf(config.description),
    codedWidth: config.codedWidth,
    codedHeight: config.codedHeight,
    colorSpace: config.colorSpace as DecoderConfigMeta['colorSpace'],
  };
}

export function audioMeta(config: AudioDecoderConfig | undefined): DecoderConfigMeta | undefined {
  if (!config) return undefined;
  return {
    codec: config.codec,
    description: bytesOf(config.description),
    sampleRate: config.sampleRate,
    numberOfChannels: config.numberOfChannels,
  };
}

/** Draws frames through a transform onto a canvas of the output size, overlays on top. */
export class FramePainter {
  private canvas: OffscreenCanvas;
  private context: OffscreenCanvasRenderingContext2D;

  constructor(
    private readonly transform: FrameTransform,
    private readonly codedWidth: number,
    private readonly codedHeight: number,
    private readonly overlays: readonly VideoOverlay[] = [],
  ) {
    this.canvas = new OffscreenCanvas(transform.width, transform.height);
    const context = this.canvas.getContext('2d', { alpha: false });
    if (!context) {
      this.dispose();
      throw new ToolError(s.encodeFailed, { detail: s.encodeFailedDetail });
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    this.context = context;
  }

  paint(image: VideoFrame | ImageBitmap, timestamp: number, duration: number): VideoFrame {
    const t = this.transform;
    const width = 'displayWidth' in image ? image.displayWidth : image.width;
    const height = 'displayHeight' in image ? image.displayHeight : image.height;
    // The source rectangle is in the track's coded pixels; a decoder may report its frames at a
    // slightly different size (padding, pixel aspect), so scale to what it hands over.
    const rx = width / Math.max(1, this.codedWidth);
    const ry = height / Math.max(1, this.codedHeight);
    const c = this.context;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#000';
    c.fillRect(0, 0, t.width, t.height);
    c.setTransform(...t.matrix);
    c.drawImage(image, t.sx * rx, t.sy * ry, t.sw * rx, t.sh * ry, 0, 0, t.dw, t.dh);
    if (this.overlays.length > 0) {
      // In output pixels, over the finished picture.
      c.setTransform(1, 0, 0, 1, 0, 0);
      const time = timestamp / 1e6;
      for (const o of this.overlays) {
        if (time >= o.start - 1e-6 && time < o.end - 1e-6) {
          c.drawImage(o.image, o.x, o.y, o.width, o.height);
        }
      }
    }
    return new VideoFrame(this.canvas, { timestamp, duration });
  }

  /** Releases the OffscreenCanvas backing store immediately rather than waiting for GC. */
  dispose(): void {
    this.canvas.width = 0;
    this.canvas.height = 0;
  }
}

/**
 * What a pass after the forward one (a boomerang's backward pass) is given: `paint` draws a decoded
 * frame as an output frame shown at `time` (output seconds), `put` encodes such a frame and closes
 * it, waiting while the encoder is busy; `failed` says whether the encoder has stopped.
 */
export type PassTools = {
  paint(image: VideoFrame, time: number, duration: number): VideoFrame;
  put(frame: VideoFrame, time: number, duration: number): Promise<void>;
  failed(): unknown;
  signal?: AbortSignal;
};

type VideoInput =
  | { kind: 'samples'; source: ByteSource; track: TrackSamples; facts: SourceFacts }
  | { kind: 'page'; nextFrame: () => Promise<PageFrame | null>; width: number; height: number };

/** For tests: how long the pipeline may stall, and the clock its watchdog reads. */
export type PipelineOptions = { stallSeconds?: number; clock?: Clock };

/** Options for `encodeVideo`: watchdog test hooks plus an optional follow-up pass (boomerang). */
export type EncodeVideoOptions = PipelineOptions & {
  more?: (tools: PassTools) => Promise<void>;
};

/** Closes a codec unless it is closed already (closing twice throws). */
export function release(codec: { state: string; close(): void } | null): void {
  if (codec && codec.state !== 'closed') codec.close();
}

/**
 * Re-encodes the video of `[plan.start, plan.end)` into the sink. Frames keep their own timing
 * (variable frame rate included) unless the plan fixes a rate; a keyframe at least every
 * `keyframeInterval` seconds; the first frame starts the clip at zero. Every frame the encoder
 * returns reaches the sink, in decode order with decode times that rise (B-frames included), or
 * the job fails in words; a pipeline that stops producing anything for `STALL_SECONDS` is stopped.
 * Returns how far the MP4 times were moved forward for B-frames: where the edit starts playback.
 */
export async function encodeVideo(
  input: VideoInput,
  plan: Plan,
  sink: Sink,
  onProgress: (fraction: number) => void,
  options: EncodeVideoOptions = {},
): Promise<number> {
  const vplan = plan.video as Encode;
  const speed = Math.max(1e-6, (plan.end - plan.start) / Math.max(1e-6, plan.outputDuration));
  let failure: unknown = null;
  let decodeFailure: unknown = null;
  let decoder: VideoDecoder | null = null;
  let encoder: VideoEncoder | null = null;
  let painter: FramePainter | null = null;
  const stop = new AbortController();
  const fail = (error: unknown) => {
    failure ??= error;
    stop.abort(failure);
  };
  const failDecode = (error: unknown) => {
    decodeFailure ??= error;
    stop.abort(decodeFailure);
  };
  const watchdog = new Watchdog(
    () => {
      release(decoder);
      release(encoder);
      stop.abort(watchdog.stalled ?? undefined);
    },
    options.stallSeconds,
    options.clock,
  );
  const failed = () => watchdog.stalled ?? failure ?? decodeFailure;
  type Payload = { data: Uint8Array; duration: number; config?: DecoderConfigMeta };
  const order =
    plan.container === 'mp4'
      ? new DecodeOrder<Payload>((chunk) =>
          sink.addVideo(
            chunk.payload.data,
            chunk.key,
            chunk.pts,
            chunk.payload.duration,
            chunk.dts,
            chunk.payload.config,
          ),
        )
      : null;
  let encoded = 0;
  let written = 0;
  let onWritten: (() => void) | null = null;
  const notifyWritten = () => {
    onWritten?.();
  };
  const waitForWritten = (maxMs = 1000): Promise<void> => {
    if (written >= encoded || failed()) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (onWritten === check) onWritten = null;
        stop.signal.removeEventListener('abort', done);
        resolve();
      };
      const check = () => {
        if (written >= encoded || failed()) done();
      };
      const timer = setTimeout(done, maxMs);
      onWritten = check;
      stop.signal.addEventListener('abort', done, { once: true });
      check();
    });
  };

  try {
    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => {
        watchdog.beat();
        if (failed()) return;
        // An error here (the muxer refusing a sample) is the job's error: thrown from this
        // callback it would be reported nowhere, and the frame would be missing from the file.
        try {
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          const payload: Payload = {
            data,
            duration: (chunk.duration ?? 0) / 1e6,
            config: videoMeta(meta?.decoderConfig),
          };
          const pts = chunk.timestamp / 1e6;
          if (order) order.push(pts, chunk.type === 'key', payload);
          else
            sink.addVideo(
              data,
              chunk.type === 'key',
              pts,
              payload.duration,
              undefined,
              payload.config,
            );
          written += 1;
          notifyWritten();
        } catch (error) {
          fail(error);
        }
      },
      error: (error) => {
        fail(error);
      },
    });
    encoder = videoEncoder;
    videoEncoder.configure({
      codec: vplan.codecString,
      width: vplan.width,
      height: vplan.height,
      bitrate: vplan.bitrate,
      framerate: vplan.nominalRate,
      bitrateMode: 'variable',
      latencyMode: 'quality',
      hardwareAcceleration: vplan.hardware ? 'prefer-hardware' : 'no-preference',
      ...(vplan.codec === 'avc' ? { avc: { format: 'avc' as const } } : {}),
    });

    const coded =
      input.kind === 'samples'
        ? {
            width: input.facts.video?.width ?? vplan.width,
            height: input.facts.video?.height ?? vplan.height,
          }
        : { width: input.width, height: input.height };
    const identity: FrameTransform = {
      sx: 0,
      sy: 0,
      sw: coded.width,
      sh: coded.height,
      dw: vplan.width,
      dh: vplan.height,
      matrix: [1, 0, 0, 1, 0, 0],
      width: vplan.width,
      height: vplan.height,
    };
    painter = vplan.transform
      ? new FramePainter(vplan.transform, coded.width, coded.height, vplan.overlays)
      : null;
    let lastKey = -Infinity;
    const total = Math.max(1e-6, plan.outputDuration);

    /** Encodes an output frame shown at `time`, a keyframe when one is due, and closes it. */
    function encodeFrame(frame: VideoFrame, time: number) {
      const key = encoded === 0 || time - lastKey >= vplan.keyframeInterval - 1e-6;
      if (key) lastKey = time;
      try {
        videoEncoder.encode(frame, { keyFrame: key });
      } finally {
        frame.close();
      }
      encoded += 1;
    }

    const encodeAt = (image: VideoFrame | ImageBitmap, time: number, duration: number) => {
      const timestamp = Math.round(time * 1e6);
      const length = Math.max(1, Math.round(duration * 1e6));
      let frame: VideoFrame;
      const sameSize =
        image instanceof VideoFrame &&
        image.displayWidth === vplan.width &&
        image.displayHeight === vplan.height;
      if (!painter && !sameSize) {
        painter = new FramePainter(identity, coded.width, coded.height, vplan.overlays);
      }
      if (painter) frame = painter.paint(image, timestamp, length);
      else frame = new VideoFrame(image as VideoFrame, { timestamp, duration: length });
      encodeFrame(frame, time);
      onProgress(Math.min(1, (time + duration) / total));
    };

    /** Places a frame shown over [time, time + duration) of the source into the output. */
    const place = (image: VideoFrame | ImageBitmap, time: number, duration: number) => {
      if (!overlaps(time, duration, plan.start, plan.end)) return;
      let from = outputTime(time, plan.start, speed);
      const to = outputTime(Math.min(time + duration, plan.end), plan.start, speed);
      if (encoded === 0) from = 0;
      if (vplan.frameRate) {
        const [first, end] = frameSlots(from, to, vplan.frameRate);
        for (let k = encoded === 0 ? 0 : first; k < end; k += 1) {
          encodeAt(image, k / vplan.frameRate, 1 / vplan.frameRate);
        }
      } else {
        encodeAt(image, from, Math.max(to - from, 1e-6));
      }
    };

    if (input.kind === 'page') {
      for (;;) {
        try {
          await waitForQueue(videoEncoder, MAX_QUEUE, failed, stop.signal);
        } catch {
          break;
        }
        if (failed()) break;
        const next = await watchdog.guard(input.nextFrame());
        watchdog.beat();
        if (!next) break;
        try {
          if (!failed()) place(next.bitmap, next.time, next.duration);
        } catch (error) {
          fail(error);
        } finally {
          next.bitmap.close();
        }
      }
    } else {
      const { track, source } = input;
      const table = track.table;
      const videoDecoder = new VideoDecoder({
        output: (frame) => {
          watchdog.beat();
          try {
            if (!failed()) place(frame, frame.timestamp / 1e6, (frame.duration ?? 0) / 1e6);
          } catch (error) {
            fail(error);
          } finally {
            frame.close();
          }
        },
        error: (error) => {
          failDecode(error);
        },
      });
      decoder = videoDecoder;
      videoDecoder.configure({
        codec: track.codec,
        codedWidth: coded.width,
        codedHeight: coded.height,
        ...(track.description ? { description: track.description } : {}),
      });
      const range = videoRange(table, plan.start, plan.end);
      const reader = new SampleReader(source);
      try {
        for (let i = range.first; i <= range.last; i += 1) {
          await waitForQueue(videoDecoder, MAX_QUEUE, failed, stop.signal);
          await waitForQueue(videoEncoder, MAX_QUEUE, failed, stop.signal);
          if (failed()) break;
          const data = await watchdog.guard(reader.read(table.offset[i] ?? 0, table.size[i] ?? 0));
          videoDecoder.decode(
            new EncodedVideoChunk({
              type: table.sync[i] ? 'key' : 'delta',
              timestamp: Math.round(presentationTime(table, i) * 1e6),
              duration: Math.round(sampleDuration(table, i) * 1e6),
              data,
            }),
          );
        }
        if (!failed()) await watchdog.guard(videoDecoder.flush());
      } catch (error) {
        if (!failed()) failDecode(error);
      } finally {
        release(videoDecoder);
      }
    }
    if (options.more && !failed()) {
      const draw = (painter ??= new FramePainter(
        identity,
        coded.width,
        coded.height,
        vplan.overlays,
      ));
      try {
        await watchdog.guard(
          options.more({
            paint: (image, time, duration) => {
              watchdog.beat();
              return draw.paint(
                image,
                Math.round(time * 1e6),
                Math.max(1, Math.round(duration * 1e6)),
              );
            },
            put: async (frame, time) => {
              try {
                await waitForQueue(videoEncoder, MAX_QUEUE, failed, stop.signal);
              } catch {
                frame.close();
                return;
              }
              if (failed()) frame.close();
              else {
                watchdog.beat();
                encodeFrame(frame, time);
              }
            },
            failed,
            signal: stop.signal,
          }),
        );
      } catch (error) {
        if (!watchdog.stalled) fail(error);
      }
    }
    try {
      if (!failed()) {
        await watchdog.guard(videoEncoder.flush());
        // Every output is delivered before flush settles, in the specification; an engine that
        // settles first gets a moment for the rest, so none is lost from the file.
        await watchdog.guard(waitForWritten(1000));
        order?.flush();
      }
    } catch (error) {
      if (!watchdog.stalled) fail(error);
    }
  } finally {
    watchdog.dispose();
    painter?.dispose();
    release(decoder);
    release(encoder);
  }
  if (watchdog.stalled) throw watchdog.stalled;
  if (decodeFailure && !failure) {
    throw new ToolError(s.decodeFailed, { detail: s.decodeFailedDetail, cause: decodeFailure });
  }
  if (failure) {
    if (failure instanceof ToolError) throw failure;
    throw new ToolError(s.encodeFailed, { detail: s.encodeFailedDetail, cause: failure });
  }
  if (encoded === 0) throw new ToolError(s.decodeFailed, { detail: s.decodeFailedDetail });
  return order?.shift ?? 0;
}

/** Mixes any number of channels down to `count` (1 or 2), keeping centre and surrounds audible. */
export function mixChannels(planes: Float32Array[], count: number): Float32Array[] {
  if (planes.length === count) return planes;
  const length = planes[0]?.length ?? 0;
  if (count === 1 || planes.length === 1) {
    const mono = new Float32Array(length);
    for (const plane of planes)
      for (let i = 0; i < length; i += 1)
        mono[i] = (mono[i] ?? 0) + (plane[i] ?? 0) / planes.length;
    return count === 1 ? [mono] : [mono, mono.slice()];
  }
  // Two or more channels to stereo: front pair, centre and surrounds (5.1 order L R C LFE Ls Rs).
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const g = Math.SQRT1_2;
  const [l, r, c, , ls, rs] = planes;
  const norm = 1 / (1 + (c ? g : 0) + (ls || rs ? g : 0));
  for (let i = 0; i < length; i += 1) {
    const centre = c ? (c[i] ?? 0) * g : 0;
    left[i] = ((l?.[i] ?? 0) + centre + (ls ? (ls[i] ?? 0) * g : 0)) * norm;
    right[i] = ((r?.[i] ?? 0) + centre + (rs ? (rs[i] ?? 0) * g : 0)) * norm;
  }
  return [left, right];
}

export function planesOf(data: AudioData): Float32Array[] {
  const planes: Float32Array[] = [];
  for (let c = 0; c < data.numberOfChannels; c += 1) {
    const plane = new Float32Array(data.numberOfFrames);
    data.copyTo(plane, { planeIndex: c, format: 'f32-planar' });
    planes.push(plane);
  }
  return planes;
}

/** Feeds planar samples to an AudioEncoder in pieces, timed from `startTime` (output seconds). */
export class PcmFeeder {
  private sent = 0;

  constructor(
    private readonly encoder: AudioEncoder,
    private readonly sampleRate: number,
  ) {}

  push(planes: Float32Array[]): void {
    const frames = planes[0]?.length ?? 0;
    if (frames === 0) return;
    const data = new Float32Array(frames * planes.length);
    planes.forEach((plane, c) => data.set(plane, c * frames));
    const audio = new AudioData({
      format: 'f32-planar',
      sampleRate: this.sampleRate,
      numberOfFrames: frames,
      numberOfChannels: planes.length,
      timestamp: Math.round((this.sent / this.sampleRate) * 1e6),
      data,
    });
    try {
      this.encoder.encode(audio);
    } finally {
      audio.close();
    }
    this.sent += frames;
  }
}

type AudioInput =
  | { kind: 'samples'; source: ByteSource; track: TrackSamples; facts: SourceFacts }
  | { kind: 'page'; pcm: PagePcm };

/** What `encodeAudio` is given besides the plan: a repeat's layout, and where to report the level. */
export type AudioExtras = {
  shape?: PassShape | null;
  onReport?: (report: JobReport) => void;
};

/** Options for `encodeAudio`: watchdog test hooks plus repeat/gain extras. */
export type EncodeAudioOptions = PipelineOptions & AudioExtras;

/** A copy of `plane` exactly `length` samples long: cut, or padded with silence. */
function fitLength(plane: Float32Array, length: number): Float32Array {
  if (plane.length === length) return plane;
  const out = new Float32Array(length);
  out.set(plane.subarray(0, Math.min(length, plane.length)));
  return out;
}

/**
 * Re-encodes the sound of the clip into the sink: decoded (or handed over from the page), cut at
 * the sample, mixed to the plan's channels, resampled or stretched in time if asked, its level
 * changed if asked, encoded. Output packets are timed back to back from zero, so sound and picture
 * both start at the cut. With a repeat's `shape`, one unit (forwards, then backwards for a
 * boomerang) is fed `count` times, each starting at the sample its picture starts at.
 */
export async function encodeAudio(
  input: AudioInput,
  plan: Plan,
  sink: Sink,
  options: EncodeAudioOptions = {},
): Promise<void> {
  const aplan = plan.audio as AudioEncode;
  const level = aplan.gain ? new LevelChange(aplan.gain.db, aplan.gain.guard) : null;
  let failure: unknown = null;
  let thrown: unknown = null;
  let written = 0;
  let decoder: AudioDecoder | null = null;
  let encoder: AudioEncoder | null = null;
  const stop = new AbortController();
  const fail = (error: unknown) => {
    failure ??= error;
    stop.abort(failure);
  };
  const watchdog = new Watchdog(
    () => {
      release(decoder);
      release(encoder);
      stop.abort(watchdog.stalled ?? undefined);
    },
    options.stallSeconds,
    options.clock,
  );
  try {
    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        watchdog.beat();
        if (failure || watchdog.stalled) return;
        // As for video: an error here is the job's, not lost in a callback.
        try {
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          const duration = (chunk.duration ?? 0) / 1e6;
          sink.addAudio(data, written, duration, audioMeta(meta?.decoderConfig));
          written += duration;
        } catch (error) {
          fail(error);
        }
      },
      error: (error) => {
        fail(error);
      },
    });
    encoder = audioEncoder;
    await encodeAudioWith(
      input,
      plan,
      audioEncoder,
      watchdog,
      () => failure,
      (made) => {
        decoder = made;
      },
      options.shape ?? null,
      level,
      stop.signal,
    );
  } catch (error) {
    thrown = error;
  } finally {
    watchdog.dispose();
    release(decoder);
    release(encoder);
  }
  if (watchdog.stalled) throw watchdog.stalled;
  if (thrown instanceof ToolError) throw thrown;
  const cause = failure ?? thrown;
  if (cause) {
    if (cause instanceof ToolError) throw cause;
    throw new ToolError(s.encodeFailed, { detail: s.encodeFailedDetail, cause });
  }
  if (level) options.onReport?.({ audio: level.report() });
}

/** The body of `encodeAudio`: feeds `encoder` and flushes it; the caller releases both codecs. */
async function encodeAudioWith(
  input: AudioInput,
  plan: Plan,
  encoder: AudioEncoder,
  watchdog: Watchdog,
  encodeFailure: () => unknown,
  onDecoder: (decoder: AudioDecoder) => void,
  shape: PassShape | null,
  level: LevelChange | null,
  stopSignal: AbortSignal,
): Promise<void> {
  const aplan = plan.audio as AudioEncode;
  encoder.configure({
    codec: aplan.codecString,
    sampleRate: aplan.sampleRate,
    numberOfChannels: aplan.channels,
    bitrate: aplan.bitrate,
  });
  const feeder = new PcmFeeder(encoder, aplan.sampleRate);
  const length = plan.end - plan.start;
  const collect = Math.abs(aplan.tempo - 1) > 1e-9 || shape !== null;

  const failed = () => watchdog.stalled ?? encodeFailure();

  const feed = async (channels: Float32Array[]): Promise<void> => {
    const step = 4096;
    const frames = channels[0]?.length ?? 0;
    for (let at = 0; at < frames; at += step) {
      try {
        await waitForQueue(encoder, MAX_QUEUE * 4, failed, stopSignal);
      } catch {
        return;
      }
      if (failed()) return;
      feeder.push(channels.map((c) => c.subarray(at, Math.min(frames, at + step))));
    }
  };

  /** One unit of a repeat or boomerang, fed `count` times at the samples its picture starts at. */
  const feedShape = async (channels: Float32Array[], layout: PassShape): Promise<void> => {
    const rate = aplan.sampleRate;
    const forward = Math.round(layout.pass * rate);
    const unit = channels.map((c) => {
      const ahead = fitLength(c, forward);
      if (!layout.backward) return ahead;
      const from = Math.max(0, Math.round((layout.backward.from - plan.start) * rate));
      const to = Math.min(c.length, Math.round((layout.backward.to - plan.start) * rate));
      const back = c.slice(from, Math.max(from, to)).reverse();
      const out = new Float32Array(ahead.length + back.length);
      out.set(ahead);
      out.set(back, ahead.length);
      return out;
    });
    for (let k = 0; k < layout.count; k += 1) {
      if (failed()) return;
      const frames = Math.round((k + 1) * layout.unit * rate) - Math.round(k * layout.unit * rate);
      await feed(unit.map((c) => fitLength(c, frames)));
    }
  };

  const finishPcm = async (pcm: PcmAudio): Promise<void> => {
    let audio = pcm.sampleRate === aplan.sampleRate ? pcm : resample(pcm, aplan.sampleRate);
    if (Math.abs(aplan.tempo - 1) > 1e-9) {
      audio =
        aplan.pitch === 'change'
          ? changeSpeed(audio, aplan.tempo)
          : timeStretch(audio, aplan.tempo);
    }
    const channels = mixChannels(audio.channels, aplan.channels);
    if (level) {
      if (!level.decided) level.measure(channels);
      level.apply(channels);
    }
    if (shape) await feedShape(channels, shape);
    else await feed(channels);
  };

  if (input.kind === 'page') {
    await finishPcm({ sampleRate: input.pcm.sampleRate, channels: input.pcm.channels });
  } else {
    const facts = input.facts.audio;
    const table = input.track.table;
    const range = audioRange(table, plan.start, plan.end, AUDIO_PREROLL);
    let decodeRate = facts?.sampleRate ?? aplan.sampleRate;
    const gathered: Float32Array[][] = [];
    let gatheredFrames = 0;
    const streaming = !collect;

    /** Decodes the clip's packets, handing each piece of sound (cut to the clip) to `take`. */
    const decodeClip = async (take: (planes: Float32Array[], rate: number) => void) => {
      let decodeFailure: unknown = null;
      const clipStop = new AbortController();
      const onParentAbort = () => clipStop.abort(stopSignal.reason);
      if (stopSignal.aborted) clipStop.abort(stopSignal.reason);
      else stopSignal.addEventListener('abort', onParentAbort, { once: true });
      const failDecode = (error: unknown) => {
        decodeFailure ??= error;
        clipStop.abort(decodeFailure);
      };
      const checkFailed = () => watchdog.stalled ?? encodeFailure() ?? decodeFailure;
      const decoder = new AudioDecoder({
        output: (data) => {
          watchdog.beat();
          try {
            if (encodeFailure() || watchdog.stalled) return;
            decodeRate = data.sampleRate;
            const begin = data.timestamp / 1e6;
            const frames = data.numberOfFrames;
            const from = Math.max(0, Math.round((plan.start - begin) * data.sampleRate));
            const to = Math.min(frames, Math.round((plan.end - begin) * data.sampleRate));
            if (to <= from) return;
            take(
              planesOf(data).map((p) => p.subarray(from, to)),
              data.sampleRate,
            );
          } catch (error) {
            failDecode(error);
          } finally {
            data.close();
          }
        },
        error: (error) => {
          failDecode(error);
        },
      });
      onDecoder(decoder);
      const reader = new SampleReader(input.source);
      try {
        decoder.configure({
          codec: input.track.codec,
          sampleRate: facts?.sampleRate ?? aplan.sampleRate,
          numberOfChannels: facts?.channels ?? aplan.channels,
          ...(input.track.description ? { description: input.track.description } : {}),
        });
        if (range) {
          for (let i = range.first; i <= range.last; i += 1) {
            await waitForQueue(decoder, MAX_QUEUE * 4, checkFailed, clipStop.signal);
            await waitForQueue(encoder, MAX_QUEUE * 4, checkFailed, clipStop.signal);
            if (checkFailed()) break;
            const data = await watchdog.guard(
              reader.read(table.offset[i] ?? 0, table.size[i] ?? 0),
            );
            decoder.decode(
              new EncodedAudioChunk({
                type: 'key',
                timestamp: Math.round(presentationTime(table, i) * 1e6),
                duration: Math.round(sampleDuration(table, i) * 1e6),
                data,
              }),
            );
          }
        }
        if (!checkFailed()) {
          await watchdog.guard(decoder.flush());
        }
      } catch (error) {
        if (!watchdog.stalled && !encodeFailure()) failDecode(error);
      } finally {
        stopSignal.removeEventListener('abort', onParentAbort);
        release(decoder);
      }
      if (watchdog.stalled) return;
      if (decodeFailure) {
        if (decodeFailure instanceof ToolError) throw decodeFailure;
        throw new ToolError(s.decodeFailed, { detail: s.decodeFailedDetail, cause: decodeFailure });
      }
    };

    if (collect || (facts && facts.sampleRate !== aplan.sampleRate)) {
      checkDuration(length, Math.max(decodeRate, aplan.sampleRate), facts?.channels ?? 2);
    }
    // Sound fed as it is decoded is measured first, so a boost can stop short of clipping.
    if (level && streaming) {
      await decodeClip((planes) => level.measure(mixChannels(planes, aplan.channels)));
      if (watchdog.stalled || encodeFailure()) return;
      level.decide();
    }
    await decodeClip((planes, rate) => {
      if (streaming && rate === aplan.sampleRate) {
        const mixed = mixChannels(planes, aplan.channels);
        level?.apply(mixed);
        feeder.push(mixed);
      } else {
        if (gathered.length === 0) {
          checkDuration(length, Math.max(rate, aplan.sampleRate), planes.length);
        }
        gathered.push(planes.map((p) => p.slice()));
        gatheredFrames += planes[0]?.length ?? 0;
      }
    });
    if (watchdog.stalled || encodeFailure()) return;
    if (gathered.length > 0) {
      const channelCount = gathered[0]?.length ?? 0;
      const channels = Array.from({ length: channelCount }, (_, c) => {
        const out = new Float32Array(gatheredFrames);
        let at = 0;
        for (const piece of gathered) {
          const plane = piece[c];
          if (plane) out.set(plane, at);
          at += piece[0]?.length ?? 0;
        }
        return out;
      });
      gathered.length = 0;
      await finishPcm({ sampleRate: decodeRate, channels });
    }
  }
  if (!watchdog.stalled && !encodeFailure()) await watchdog.guard(encoder.flush());
}
