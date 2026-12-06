/**
 * Writing: one interface over mp4-muxer and webm-muxer, fed raw samples with times in seconds,
 * and the lossless copy of a track's samples from the source file. Runs anywhere (no WebCodecs).
 */
import type { ByteSource } from '@/engines/media-container';
import { ToolError } from '@/lib/errors';
import type { TrackSamples } from './demux';
import { finishMp4, PieceWriter, type TrackEdits } from './mp4-out';
import { s } from './strings';
import { AUDIO_PREROLL, audioRange, copyTiming, videoRange, type CopyTiming } from './timeline';
import type { ColorSpace, OutputContainer } from './types';

export type VideoTrackSpec = {
  codec: 'avc' | 'hevc' | 'av1' | 'vp9' | 'vp8';
  width: number;
  height: number;
  /** MP4 only: the nine-number matrix, or a clockwise rotation. */
  matrix?: number[];
};
export type AudioTrackSpec = { codec: 'aac' | 'opus'; sampleRate: number; channels: number };

export type DecoderConfigMeta = {
  codec: string;
  description?: Uint8Array;
  codedWidth?: number;
  codedHeight?: number;
  sampleRate?: number;
  numberOfChannels?: number;
  colorSpace?: ColorSpace;
};

/** Where written samples go. Times in seconds; `dts` defaults to `pts`. */
export type Sink = {
  addVideo(
    data: Uint8Array,
    key: boolean,
    pts: number,
    duration: number,
    dts?: number,
    config?: DecoderConfigMeta,
  ): void;
  addAudio(data: Uint8Array, pts: number, duration: number, config?: DecoderConfigMeta): void;
  /** Ends the file; MP4 edits make each track start exactly where its edit says. */
  finish(edits?: TrackEdits): Uint8Array[];
};

const MP4_COLOUR = {
  primaries: ['bt709', 'bt470bg', 'smpte170m'],
  transfer: ['bt709', 'smpte170m', 'iec61966-2-1'],
  matrix: ['rgb', 'bt709', 'bt470bg', 'smpte170m'],
};

/**
 * A colour description mp4-muxer can write as a `colr` box, or undefined. It writes only a few
 * named sets and would write garbage for others (HDR among them): those are left to the bitstream,
 * which carries its own.
 */
export function writableColorSpace(space: ColorSpace | VideoColorSpaceInit | null | undefined) {
  if (!space?.primaries || !space.transfer || !space.matrix) return undefined;
  if (
    !MP4_COLOUR.primaries.includes(space.primaries) ||
    !MP4_COLOUR.transfer.includes(space.transfer) ||
    !MP4_COLOUR.matrix.includes(space.matrix)
  ) {
    return undefined;
  }
  return {
    primaries: space.primaries,
    transfer: space.transfer,
    matrix: space.matrix,
    fullRange: Boolean(space.fullRange),
  } as ColorSpace;
}

function toMeta(config: DecoderConfigMeta | undefined) {
  if (!config) return undefined;
  const { colorSpace, ...rest } = config;
  const space = writableColorSpace(colorSpace);
  return { decoderConfig: { ...rest, ...(space ? { colorSpace: space } : {}) } } as never;
}

const us = (seconds: number) => Math.max(0, seconds * 1e6);

export async function createSink(
  container: OutputContainer,
  video: VideoTrackSpec | null,
  audio: AudioTrackSpec | null,
): Promise<Sink> {
  const writer = new PieceWriter();
  if (container === 'mp4') {
    const { Muxer, StreamTarget } = await import('mp4-muxer');
    const muxer = new Muxer({
      target: new StreamTarget({ onData: (data, position) => writer.write(data, position) }),
      fastStart: false,
      firstTimestampBehavior: 'strict',
      ...(video
        ? {
            video: {
              codec: video.codec as 'avc' | 'hevc' | 'av1' | 'vp9',
              width: video.width,
              height: video.height,
              rotation: (video.matrix ?? 0) as never,
            },
          }
        : {}),
      ...(audio
        ? {
            audio: {
              codec: audio.codec,
              numberOfChannels: audio.channels,
              sampleRate: audio.sampleRate,
            },
          }
        : {}),
    });
    return {
      addVideo(data, key, pts, duration, dts = pts, config) {
        muxer.addVideoChunkRaw(
          data,
          key ? 'key' : 'delta',
          us(pts),
          us(duration),
          toMeta(config),
          us(pts) - us(dts),
        );
      },
      addAudio(data, pts, duration, config) {
        muxer.addAudioChunkRaw(data, 'key', us(pts), us(duration), toMeta(config));
      },
      finish(edits = {}) {
        muxer.finalize();
        return finishMp4(writer, edits);
      },
    };
  }
  const { Muxer, StreamTarget } = await import('webm-muxer');
  const muxer = new Muxer({
    target: new StreamTarget({ onData: (data, position) => writer.write(data, position) }),
    firstTimestampBehavior: 'permissive',
    ...(video
      ? {
          video: {
            codec: video.codec === 'vp8' ? 'V_VP8' : video.codec === 'av1' ? 'V_AV1' : 'V_VP9',
            width: video.width,
            height: video.height,
          },
        }
      : {}),
    ...(audio
      ? {
          audio: {
            codec: 'A_OPUS',
            numberOfChannels: audio.channels,
            sampleRate: audio.sampleRate,
          },
        }
      : {}),
  });
  return {
    addVideo(data, key, pts, _duration, _dts, config) {
      muxer.addVideoChunkRaw(data, key ? 'key' : 'delta', us(pts), toMeta(config));
    },
    addAudio(data, pts, _duration, config) {
      muxer.addAudioChunkRaw(data, 'key', us(pts), toMeta(config));
    },
    finish() {
      muxer.finalize();
      return writer.slices(0, writer.length);
    },
  };
}

/** Reads sample bytes through a window, so neighbouring samples cost one read. */
export class SampleReader {
  private window: Uint8Array = new Uint8Array(0);
  private windowStart = 0;

  constructor(
    private readonly source: ByteSource,
    private readonly windowSize = 4 * 1024 * 1024,
  ) {}

  async read(offset: number, size: number): Promise<Uint8Array> {
    const inside =
      offset >= this.windowStart && offset + size <= this.windowStart + this.window.length;
    if (!inside) {
      // The index names samples past the end: the file was cut short (an interrupted recording
      // or download).
      if (offset + size > this.source.size) throw new ToolError(s.damaged);
      const length = Math.min(Math.max(size, this.windowSize), this.source.size - offset);
      this.window = await this.source.read(offset, length);
      this.windowStart = offset;
      if (this.window.length < size) throw new ToolError(s.damaged);
    }
    const at = offset - this.windowStart;
    return this.window.slice(at, at + size);
  }
}

/** A track's part to copy: its samples, how they are timed in the output, and their config. */
export type CopyJob = {
  track: TrackSamples;
  first: number;
  timing: CopyTiming;
  /** The source sample of each one written, when they are not `first` onwards (a repeat). */
  index?: Uint32Array;
};

/** The video samples to copy for `[start, end)`, `start` being a keyframe time (fast cut). */
export function videoCopyJob(track: TrackSamples, start: number, end: number): CopyJob {
  const range = videoRange(track.table, start, end);
  return { track, first: range.first, timing: copyTiming(track.table, range, start, end - start) };
}

/** The audio packets to copy for `[start, end)`, trimmed exactly by the edit. */
export function audioCopyJob(track: TrackSamples, start: number, end: number): CopyJob | null {
  const range = audioRange(track.table, start, end, AUDIO_PREROLL);
  if (!range) return null;
  return { track, first: range.first, timing: copyTiming(track.table, range, start, end - start) };
}

/**
 * Copies samples into a sink without decoding them, in decode-time order across the jobs so the
 * output interleaves and the source is read front to back.
 */
export async function copySamples(
  source: ByteSource,
  sink: Sink,
  jobs: { video?: CopyJob; audio?: CopyJob },
  config: { video?: DecoderConfigMeta; audio?: DecoderConfigMeta },
  options: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {},
): Promise<void> {
  const reader = new SampleReader(source);
  const cursors = { video: 0, audio: 0 };
  const total = (jobs.video?.timing.dts.length ?? 0) + (jobs.audio?.timing.dts.length ?? 0);
  let done = 0;
  for (;;) {
    const nextVideo =
      jobs.video && cursors.video < jobs.video.timing.dts.length ? jobs.video : null;
    const nextAudio =
      jobs.audio && cursors.audio < jobs.audio.timing.dts.length ? jobs.audio : null;
    if (!nextVideo && !nextAudio) break;
    const videoTime = nextVideo ? (nextVideo.timing.dts[cursors.video] ?? 0) : Infinity;
    const audioTime = nextAudio ? (nextAudio.timing.dts[cursors.audio] ?? 0) : Infinity;
    const kind = videoTime <= audioTime ? 'video' : 'audio';
    const job = (kind === 'video' ? nextVideo : nextAudio) as CopyJob;
    const k = cursors[kind];
    const i = job.index ? (job.index[k] ?? 0) : job.first + k;
    const table = job.track.table;
    const data = await reader.read(table.offset[i] ?? 0, table.size[i] ?? 0);
    const pts = job.timing.pts[k] ?? 0;
    const duration = job.timing.duration[k] ?? 0;
    if (kind === 'video') {
      sink.addVideo(
        data,
        table.sync[i] === 1,
        pts,
        duration,
        job.timing.dts[k],
        k === 0 ? config.video : undefined,
      );
    } else {
      sink.addAudio(data, pts, duration, k === 0 ? config.audio : undefined);
    }
    cursors[kind] = k + 1;
    done += 1;
    if (done % 256 === 0) {
      options.signal?.throwIfAborted();
      options.onProgress?.(done / total);
    }
  }
  options.onProgress?.(1);
}
