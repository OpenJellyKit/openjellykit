/**
 * Carries out a plan from `planConcat`: one sink, each clip's samples copied into its place or
 * its frames and sound re-encoded there, and the edits that start playback where it should. The
 * copy-only plans run anywhere (Node tests); re-encoding needs WebCodecs and is loaded only when
 * a plan asks for it.
 */
import type { ByteSource } from '@/engines/media-container';
import { ToolError } from '@/lib/errors';
import { concatAudioTiming, concatVideoTiming, type ConcatPlan, type ConcatTiming } from './concat';
import type { ClipPicture, ClipSound } from './concat-encode';
import { demux, type Demuxed } from './demux';
import { rotationMatrix } from './geometry';
import type { TrackEdits } from './mp4-out';
import {
  createSink,
  SampleReader,
  type AudioTrackSpec,
  type DecoderConfigMeta,
  type Sink,
  type VideoTrackSpec,
} from './mux';
import { s } from './strings';
import type { PageFrame, PagePcm, PipelineOptions } from './transcode';
import type { SampleTable } from './types';

export type ConcatIO = {
  /** How far along the whole job is, and which clip (from zero) is being worked on. */
  onProgress?: (fraction: number, clip: number) => void;
  /** The <video> fallback: the next frame of a clip from the page, or null after its last. */
  nextFrame?: (clip: number) => Promise<PageFrame | null>;
  /** A clip's sound decoded on the page, for clips whose audio comes from `pcm`. */
  pcm?: (clip: number) => Promise<PagePcm | null>;
  signal?: AbortSignal;
  /** For tests: the stall watchdog's settings. */
  pipeline?: PipelineOptions;
};

/** Samples of one track to write: which, and when. */
type Lane = { table: SampleTable; index: ArrayLike<number> | null; timing: ConcatTiming };

/** Writes one clip's copied samples, picture and sound in decode-time order. */
async function copyClip(
  source: ByteSource,
  sink: Sink,
  lanes: { video?: Lane; audio?: Lane },
  config: { video?: DecoderConfigMeta; audio?: DecoderConfigMeta },
  signal: AbortSignal | undefined,
  onProgress: (fraction: number) => void,
): Promise<void> {
  const reader = new SampleReader(source);
  const cursors = { video: 0, audio: 0 };
  const total = (lanes.video?.timing.dts.length ?? 0) + (lanes.audio?.timing.dts.length ?? 0);
  let done = 0;
  for (;;) {
    const video = lanes.video && cursors.video < lanes.video.timing.dts.length ? lanes.video : null;
    const audio = lanes.audio && cursors.audio < lanes.audio.timing.dts.length ? lanes.audio : null;
    if (!video && !audio) break;
    const videoTime = video ? (video.timing.dts[cursors.video] ?? 0) : Infinity;
    const audioTime = audio ? (audio.timing.dts[cursors.audio] ?? 0) : Infinity;
    const kind = videoTime <= audioTime ? 'video' : 'audio';
    const lane = (kind === 'video' ? video : audio) as Lane;
    const k = cursors[kind];
    const i = lane.index ? (lane.index[k] ?? 0) : k;
    const data = await reader.read(lane.table.offset[i] ?? 0, lane.table.size[i] ?? 0);
    const pts = lane.timing.pts[k] ?? 0;
    const duration = lane.timing.duration[k] ?? 0;
    if (kind === 'video') {
      sink.addVideo(
        data,
        lane.table.sync[i] === 1,
        pts,
        duration,
        lane.timing.dts[k],
        config.video,
      );
      config.video = undefined;
    } else {
      sink.addAudio(data, pts, duration, config.audio);
      config.audio = undefined;
    }
    cursors[kind] = k + 1;
    done += 1;
    if (done % 256 === 0) {
      signal?.throwIfAborted();
      onProgress(done / total);
    }
  }
}

/**
 * Joins `sources` (one per clip of the plan, in order) and returns the parts of the finished file
 * (join them in a Blob). Clips are worked on one at a time; a clip that is only copied is read by
 * offset, a few megabytes at a time.
 */
export async function runConcat(
  sources: readonly ByteSource[],
  plan: ConcatPlan,
  io: ConcatIO = {},
): Promise<Uint8Array[]> {
  const { signal } = io;
  const count = plan.clips.length;
  if (sources.length !== count) throw new ToolError(s.damaged);
  const total = Math.max(1e-6, plan.outputDuration);
  const copyVideo = plan.video.mode === 'copy';
  const copyAudio = plan.audio.mode === 'copy';
  const encodeVideo = plan.video.mode === 'encode';
  const encodeAudio = plan.audio.mode === 'encode';

  const demuxed: (Demuxed | null)[] = [];
  for (const [index, clip] of plan.clips.entries()) {
    const source = sources[index];
    const needed =
      copyVideo ||
      copyAudio ||
      (encodeVideo && clip.source === 'samples') ||
      (encodeAudio && clip.audio === 'samples');
    demuxed.push(needed && source ? await demux(source, signal) : null);
    signal?.throwIfAborted();
  }
  const trackOf = (index: number, kind: 'video' | 'audio') => {
    const track = demuxed[index]?.[kind];
    // The plan was made from these files' own tables: a track missing now means another file.
    if (!track) throw new ToolError(s.damaged);
    return track;
  };

  const videoSpec: VideoTrackSpec =
    plan.video.mode === 'copy'
      ? {
          codec: plan.video.codec,
          width: plan.video.width,
          height: plan.video.height,
          matrix: plan.video.matrix,
        }
      : {
          codec: plan.video.codec,
          width: plan.video.width,
          height: plan.video.height,
          matrix: rotationMatrix(0),
        };
  const audioSpec: AudioTrackSpec | null =
    plan.audio.mode === 'drop'
      ? null
      : {
          codec: plan.audio.codec,
          sampleRate: plan.audio.sampleRate,
          channels: plan.audio.channels,
        };
  const sink = await createSink(plan.container, videoSpec, audioSpec);
  signal?.throwIfAborted();

  const tiled = copyAudio
    ? concatAudioTiming(
        plan.clips.map((clip, index) => ({
          table: trackOf(index, 'audio').table,
          zero: clip.zero,
          at: clip.at,
          length: clip.length,
        })),
      )
    : null;

  // Shares of the whole for reporting: by output time, and within a clip the picture is the work.
  let current = 0;
  const report = (index: number, within: number) => {
    const clip = plan.clips[index];
    if (!clip) return;
    const fraction = (clip.at + clip.length * Math.min(1, Math.max(0, within))) / total;
    current = Math.max(current, Math.min(1, fraction));
    io.onProgress?.(current, index);
  };

  const whole = { empty: 0, mediaTime: 0, duration: plan.outputDuration };
  const edits: TrackEdits = {};
  const config: { video?: DecoderConfigMeta; audio?: DecoderConfigMeta } = {};
  const head = demuxed[0];
  if (copyVideo && head?.video && head.facts.video) {
    config.video = {
      codec: head.video.codec,
      description: head.video.description ?? undefined,
      codedWidth: head.facts.video.width,
      codedHeight: head.facts.video.height,
      ...(head.facts.video.colorSpace ? { colorSpace: head.facts.video.colorSpace } : {}),
    };
  }
  if (copyAudio && head?.audio && head.facts.audio) {
    config.audio = {
      codec: head.audio.codec,
      description: head.audio.description ?? undefined,
      sampleRate: head.facts.audio.sampleRate,
      numberOfChannels: head.facts.audio.channels,
    };
  }

  const session =
    encodeVideo || encodeAudio
      ? (await import('./concat-encode')).openConcatSession(
          plan,
          sink,
          // The session reports against the whole output; the clip is the one in hand.
          (fraction) => {
            current = Math.max(current, fraction);
            io.onProgress?.(current, working);
          },
          io.pipeline,
        )
      : null;
  let working = 0;
  try {
    for (const [index, clip] of plan.clips.entries()) {
      const source = sources[index];
      if (!source) continue;
      working = index;
      signal?.throwIfAborted();
      io.onProgress?.(current, index);

      if (session && encodeAudio) {
        const track = demuxed[index]?.audio;
        const facts = demuxed[index]?.facts.audio;
        let sound: ClipSound;
        if (clip.audio === 'silence') sound = { kind: 'silence' };
        else if (clip.audio === 'samples' && track && facts) {
          sound = { kind: 'samples', source, track, facts };
        } else sound = { kind: 'page', pcm: io.pcm ? await io.pcm(index) : null };
        signal?.throwIfAborted();
        await session.audio(clip, sound);
      }

      if (copyVideo || copyAudio) {
        const lanes: { video?: Lane; audio?: Lane } = {};
        if (plan.video.mode === 'copy') {
          const table = trackOf(index, 'video').table;
          lanes.video = {
            table,
            index: null,
            timing: concatVideoTiming(table, clip.at, plan.video.delay),
          };
        }
        const tile = tiled?.tiles[index];
        if (tile)
          lanes.audio = { table: trackOf(index, 'audio').table, index: tile.index, timing: tile };
        // A copy beside an encode is the small part of the work.
        const share = encodeVideo ? 0.05 : 1;
        await copyClip(source, sink, lanes, config, signal, (f) => report(index, f * share));
      }

      if (session && encodeVideo) {
        let picture: ClipPicture;
        if (clip.source === 'samples') {
          const facts = demuxed[index]?.facts.video;
          if (!facts) throw new ToolError(s.damaged);
          picture = { kind: 'samples', source, track: trackOf(index, 'video'), facts };
        } else {
          const nextFrame = io.nextFrame;
          if (!nextFrame) {
            throw new ToolError(s.cannotDecode, { detail: s.cannotDecodeDetail });
          }
          picture = { kind: 'page', nextFrame: () => nextFrame(index), ...clip.decoded };
        }
        await session.video(index, clip, picture);
      }
      report(index, 1);
    }
    signal?.throwIfAborted();
    const shift = session ? await session.finish() : 0;
    if (plan.video.mode === 'copy') {
      edits.video = { ...whole, mediaTime: plan.video.delay };
    } else {
      // Decode times start at zero; with B-frames the pictures start `shift` later.
      edits.video = shift > 0 ? { ...whole, mediaTime: shift } : whole;
    }
    if (tiled) edits.audio = tiled.edit;
    else if (encodeAudio) edits.audio = whole;
  } finally {
    session?.close();
  }
  signal?.throwIfAborted();
  const parts = sink.finish(edits);
  io.onProgress?.(1, count - 1);
  return parts;
}
