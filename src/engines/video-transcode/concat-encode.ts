/**
 * Re-encoding joined clips with WebCodecs: one video encoder and one audio encoder for the whole
 * output, fed clip after clip, so the result is one stream with no seam in it. Each clip brings
 * its own decoder. Browser only (window or worker); loaded when a plan asks for it.
 */
import { checkDuration, resample } from '@/engines/audio-buffer';
import type { ByteSource } from '@/engines/media-container';
import { ToolError } from '@/lib/errors';
import type { ConcatClipPlan, ConcatPlan } from './concat';
import type { TrackSamples } from './demux';
import { SampleReader, type DecoderConfigMeta, type Sink } from './mux';
import { DecodeOrder } from './order';
import { s } from './strings';
import { presentationTime, sampleDuration, TIME_EPSILON } from './timeline';
import {
  audioMeta,
  FramePainter,
  MAX_QUEUE,
  mixChannels,
  PcmFeeder,
  planesOf,
  release,
  until,
  videoMeta,
  waitForQueue,
  type PageFrame,
  type PagePcm,
  type PipelineOptions,
} from './transcode';
import type { AudioTrackFacts, FrameTransform, VideoTrackFacts } from './types';
import { Watchdog } from './watchdog';

type VideoEncode = Extract<ConcatPlan['video'], { mode: 'encode' }>;
type AudioEncode = Extract<ConcatPlan['audio'], { mode: 'encode' }>;

/** Samples fed to the audio encoder at a time. */
const AUDIO_STEP = 4096;
/** Decoded sound this far (seconds) from where its timestamp puts it is moved there. */
const AUDIO_RESYNC = 0.005;

/** Where one clip's picture comes from. A page's frames are timed on the file's own clock. */
export type ClipPicture =
  | { kind: 'samples'; source: ByteSource; track: TrackSamples; facts: VideoTrackFacts }
  | { kind: 'page'; nextFrame: () => Promise<PageFrame | null>; width: number; height: number };

/** Where one clip's sound comes from. */
export type ClipSound =
  | { kind: 'samples'; source: ByteSource; track: TrackSamples; facts: AudioTrackFacts }
  | { kind: 'page'; pcm: PagePcm | null }
  | { kind: 'silence' };

/** The encoders of one joined output. Call `close` whatever happens. */
export type ConcatSession = {
  /** Encodes one clip's picture into its place in the output. */
  video(index: number, clip: ConcatClipPlan, input: ClipPicture): Promise<void>;
  /** Encodes one clip's sound, exactly as long as its picture: cut, or padded with silence. */
  audio(clip: ConcatClipPlan, input: ClipSound): Promise<void>;
  /** Flushes both encoders. Returns how far the video's times were moved forward for B-frames. */
  finish(): Promise<number>;
  close(): void;
};

/** A copy of `plane` exactly `length` samples long: cut, or padded with silence. */
function fit(plane: Float32Array, length: number): Float32Array {
  if (plane.length === length) return plane;
  const out = new Float32Array(length);
  out.set(plane.subarray(0, Math.min(length, plane.length)));
  return out;
}

/**
 * Opens the encoders a plan needs (either may be absent: a copied picture, copied or no sound).
 * `onProgress` hears how much of the output's length the picture has reached.
 */
export function openConcatSession(
  plan: ConcatPlan,
  sink: Sink,
  onProgress: (fraction: number) => void,
  options: PipelineOptions = {},
): ConcatSession {
  const vplan: VideoEncode | null = plan.video.mode === 'encode' ? plan.video : null;
  const aplan: AudioEncode | null = plan.audio.mode === 'encode' ? plan.audio : null;
  const total = Math.max(1e-6, plan.outputDuration);
  let failure: unknown = null;
  let decodeFailure: unknown = null;
  let videoDecoder: VideoDecoder | null = null;
  let audioDecoder: AudioDecoder | null = null;
  let videoEncoder: VideoEncoder | null = null;
  let audioEncoder: AudioEncoder | null = null;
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
      release(videoDecoder);
      release(audioDecoder);
      release(videoEncoder);
      release(audioEncoder);
      stop.abort(watchdog.stalled ?? undefined);
    },
    options.stallSeconds,
    options.clock,
  );
  const failed = () => watchdog.stalled ?? failure ?? decodeFailure;

  /** Ends the session's work in words once something has gone wrong. */
  const check = () => {
    if (watchdog.stalled) throw watchdog.stalled;
    if (decodeFailure && !failure) {
      throw new ToolError(s.decodeFailed, { detail: s.decodeFailedDetail, cause: decodeFailure });
    }
    if (failure) {
      if (failure instanceof ToolError) throw failure;
      throw new ToolError(s.encodeFailed, { detail: s.encodeFailedDetail, cause: failure });
    }
  };

  type Payload = { data: Uint8Array; duration: number; config?: DecoderConfigMeta };
  const order =
    vplan && plan.container === 'mp4'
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
  let lastKey = -Infinity;
  let lastTime = -Infinity;

  let audioWritten = 0;
  let fed = 0;
  let feeder: PcmFeeder | null = null;
  try {
    if (vplan) {
      const encoder = new VideoEncoder({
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
            else {
              sink.addVideo(
                data,
                chunk.type === 'key',
                pts,
                payload.duration,
                undefined,
                payload.config,
              );
            }
            written += 1;
          } catch (error) {
            fail(error);
          }
        },
        error: (error) => {
          fail(error);
        },
      });
      videoEncoder = encoder;
      encoder.configure({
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
    }

    if (aplan) {
      const encoder = new AudioEncoder({
        output: (chunk, meta) => {
          watchdog.beat();
          if (failed()) return;
          try {
            const data = new Uint8Array(chunk.byteLength);
            chunk.copyTo(data);
            const duration = (chunk.duration ?? 0) / 1e6;
            sink.addAudio(data, audioWritten, duration, audioMeta(meta?.decoderConfig));
            audioWritten += duration;
          } catch (error) {
            fail(error);
          }
        },
        error: (error) => {
          fail(error);
        },
      });
      audioEncoder = encoder;
      encoder.configure({
        codec: aplan.codecString,
        sampleRate: aplan.sampleRate,
        numberOfChannels: aplan.channels,
        bitrate: aplan.bitrate,
      });
      feeder = new PcmFeeder(encoder, aplan.sampleRate);
    }
  } catch (error) {
    close();
    throw error;
  }

  async function video(index: number, clip: ConcatClipPlan, input: ClipPicture): Promise<void> {
    const encoder = videoEncoder;
    if (!vplan || !encoder) return;
    const coded =
      input.kind === 'samples'
        ? { width: input.facts.width, height: input.facts.height }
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
    let painter: FramePainter | null = null;
    let placed = 0;

    /** Puts a frame shown over `[time, time + duration)` of the clip's file into the output. */
    const place = (image: VideoFrame | ImageBitmap, time: number, duration: number) => {
      let from = time - clip.zero;
      const to = Math.min(clip.length, from + Math.max(duration, 0));
      // Frames an edit list hides, before the clip's start or after its end, are left out.
      if (from >= clip.length - TIME_EPSILON) return;
      if (to <= TIME_EPSILON && (duration > 0 || from < -TIME_EPSILON)) return;
      from = placed === 0 ? 0 : Math.max(0, from);
      const at = clip.at + from;
      // Timestamps must rise; a decoder that hands a frame over out of order loses that frame.
      if (at <= lastTime) return;
      const timestamp = Math.round(at * 1e6);
      const length = Math.max(1, Math.round(Math.max(to - from, 1e-6) * 1e6));
      const sameSize =
        image instanceof VideoFrame &&
        image.displayWidth === vplan.width &&
        image.displayHeight === vplan.height;
      if (!painter && !sameSize) painter = new FramePainter(identity, coded.width, coded.height);
      const frame = painter
        ? painter.paint(image, timestamp, length)
        : new VideoFrame(image as VideoFrame, { timestamp, duration: length });
      // Each clip starts on a keyframe, so a seek to a join never waits on the clip before.
      const key = placed === 0 || at - lastKey >= vplan.keyframeInterval - 1e-6;
      if (key) lastKey = at;
      try {
        encoder.encode(frame, { keyFrame: key });
      } finally {
        frame.close();
      }
      encoded += 1;
      placed += 1;
      lastTime = at;
      onProgress(Math.min(1, (at + length / 1e6) / total));
    };

    try {
      painter = clip.transform ? new FramePainter(clip.transform, coded.width, coded.height) : null;
      if (input.kind === 'page') {
        for (;;) {
          try {
            await waitForQueue(encoder, MAX_QUEUE, failed, stop.signal);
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
        const decoder = new VideoDecoder({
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
        videoDecoder = decoder;
        const reader = new SampleReader(source);
        try {
          decoder.configure({
            codec: track.codec,
            codedWidth: coded.width,
            codedHeight: coded.height,
            ...(track.description ? { description: track.description } : {}),
          });
          for (let i = 0; i < table.count; i += 1) {
            await waitForQueue(decoder, MAX_QUEUE, failed, stop.signal);
            await waitForQueue(encoder, MAX_QUEUE, failed, stop.signal);
            if (failed()) break;
            const data = await watchdog.guard(
              reader.read(table.offset[i] ?? 0, table.size[i] ?? 0),
            );
            decoder.decode(
              new EncodedVideoChunk({
                type: table.sync[i] ? 'key' : 'delta',
                timestamp: Math.round(presentationTime(table, i) * 1e6),
                duration: Math.round(sampleDuration(table, i) * 1e6),
                data,
              }),
            );
          }
          if (!failed()) await watchdog.guard(decoder.flush());
        } catch (error) {
          if (!failed()) failDecode(error);
        } finally {
          release(decoder);
          videoDecoder = null;
        }
      }
    } finally {
      painter?.dispose();
    }
    check();
    if (placed === 0) {
      throw new ToolError(s.decodeFailed, { detail: s.decodeFailedDetail });
    }
  }

  /** Feeds planar samples at the output's rate and channel count, waiting while the encoder is busy. */
  async function feed(channels: Float32Array[]): Promise<void> {
    const encoder = audioEncoder;
    if (!encoder || !feeder) return;
    const frames = channels[0]?.length ?? 0;
    for (let at = 0; at < frames; at += AUDIO_STEP) {
      try {
        await waitForQueue(encoder, MAX_QUEUE * 4, failed, stop.signal);
      } catch {
        return;
      }
      if (failed()) return;
      feeder.push(channels.map((c) => c.subarray(at, Math.min(frames, at + AUDIO_STEP))));
    }
    fed += frames;
  }

  function silence(frames: number, channels: number): Float32Array[] {
    return Array.from({ length: channels }, () => new Float32Array(Math.max(0, frames)));
  }

  async function audio(clip: ConcatClipPlan, input: ClipSound): Promise<void> {
    const encoder = audioEncoder;
    const push = feeder;
    if (!aplan || !encoder || !push) return;
    const rate = aplan.sampleRate;
    // Counted from the start of the output, so rounding never adds up from clip to clip.
    const need = Math.round((clip.at + clip.length) * rate) - fed;
    if (need <= 0) return;

    /** Hands sound to the encoder at once, in pieces: from inside a decoder's callback. */
    const pushNow = (channels: Float32Array[]) => {
      const frames = channels[0]?.length ?? 0;
      for (let at = 0; at < frames; at += AUDIO_STEP) {
        push.push(channels.map((c) => c.subarray(at, Math.min(frames, at + AUDIO_STEP))));
      }
    };

    /** Sound for the whole clip, from its first frame: brought to the output's form and length. */
    const whole = async (pcm: PagePcm | null) => {
      if (!pcm || pcm.channels.length === 0) {
        await feed(silence(need, aplan.channels));
        return;
      }
      const at = pcm.sampleRate === rate ? pcm : resample(pcm, rate);
      await feed(mixChannels(at.channels, aplan.channels).map((c) => fit(c, need)));
    };

    if (input.kind === 'silence') {
      await feed(silence(need, aplan.channels));
    } else if (input.kind === 'page') {
      await whole(input.pcm);
    } else {
      const { track, source, facts } = input;
      const table = track.table;
      let position = 0;
      let first = true;
      // Sound at another rate is gathered whole and resampled once: piece by piece would click.
      let gathered: { rate: number; channels: Float32Array[] } | null = null;

      /** Where a piece of decoded sound belongs in the clip, in samples at `at`. */
      const locate = (time: number, at: number, frames: number, limit: number) => {
        const wanted = Math.round((time - clip.zero) * at);
        // Pieces follow one another; only a real gap or overlap moves one (and always the first).
        const target = first || Math.abs(wanted - position) > AUDIO_RESYNC * at ? wanted : position;
        first = false;
        const skip = Math.max(0, position - target);
        const start = Math.max(position, target);
        const take = Math.max(0, Math.min(frames - skip, limit - start));
        return { skip, start, take };
      };

      const decoder = new AudioDecoder({
        output: (data) => {
          watchdog.beat();
          try {
            if (failed()) return;
            const from = data.sampleRate;
            const planes = planesOf(data);
            const time = data.timestamp / 1e6;
            if (from === rate && !gathered) {
              const { skip, start, take } = locate(time, rate, data.numberOfFrames, need);
              if (take <= 0) return;
              if (start > position) pushNow(silence(start - position, aplan.channels));
              pushNow(
                mixChannels(
                  planes.map((p) => p.subarray(skip, skip + take)),
                  aplan.channels,
                ),
              );
              position = start + take;
            } else {
              if (!gathered) {
                checkDuration(clip.length, Math.max(from, rate), planes.length);
                const frames = Math.round(clip.length * from);
                gathered = {
                  rate: from,
                  channels: planes.map(() => new Float32Array(frames)),
                };
              }
              const limit = gathered.channels[0]?.length ?? 0;
              const { skip, start, take } = locate(time, gathered.rate, data.numberOfFrames, limit);
              if (take <= 0) return;
              gathered.channels.forEach((channel, c) => {
                const plane = planes[c];
                if (plane) channel.set(plane.subarray(skip, skip + take), start);
              });
              position = start + take;
            }
          } catch (error) {
            fail(error);
          } finally {
            data.close();
          }
        },
        error: (error) => {
          failDecode(error);
        },
      });
      audioDecoder = decoder;
      const reader = new SampleReader(source);
      try {
        decoder.configure({
          codec: track.codec,
          sampleRate: facts.sampleRate,
          numberOfChannels: facts.channels,
          ...(track.description ? { description: track.description } : {}),
        });
        for (let i = 0; i < table.count; i += 1) {
          await waitForQueue(decoder, MAX_QUEUE * 4, failed, stop.signal);
          await waitForQueue(encoder, MAX_QUEUE * 4, failed, stop.signal);
          if (failed()) break;
          const data = await watchdog.guard(reader.read(table.offset[i] ?? 0, table.size[i] ?? 0));
          decoder.decode(
            new EncodedAudioChunk({
              type: 'key',
              timestamp: Math.round(presentationTime(table, i) * 1e6),
              duration: Math.round(sampleDuration(table, i) * 1e6),
              data,
            }),
          );
        }
        if (!failed()) await watchdog.guard(decoder.flush());
      } catch (error) {
        if (!failed()) failDecode(error);
      } finally {
        release(decoder);
        audioDecoder = null;
      }
      check();
      const held = gathered as { rate: number; channels: Float32Array[] } | null;
      if (held) {
        await whole({ sampleRate: held.rate, channels: held.channels });
      } else {
        // What was pushed as it was decoded, then silence to the end of the clip's picture.
        fed += position;
        if (position < need) await feed(silence(need - position, aplan.channels));
      }
    }
    check();
  }

  async function finish(): Promise<number> {
    try {
      if (audioEncoder && !failed()) await watchdog.guard(audioEncoder.flush());
      if (videoEncoder && !failed()) {
        await watchdog.guard(videoEncoder.flush());
        // Every output is delivered before flush settles, in the specification; an engine that
        // settles first gets a moment for the rest, so none is lost from the file.
        await watchdog.guard(until(() => written >= encoded, failed, 1000));
        if (!failed()) order?.flush();
      }
    } catch (error) {
      if (!watchdog.stalled) fail(error);
    }
    check();
    return order?.shift ?? 0;
  }

  function close(): void {
    watchdog.dispose();
    stop.abort();
    release(videoDecoder);
    release(audioDecoder);
    release(videoEncoder);
    release(audioEncoder);
  }

  return { video, audio, finish, close };
}
