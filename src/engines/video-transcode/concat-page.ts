/**
 * Joining clips, from the page: reading each clip, asking the browser what it can do for the set,
 * planning, and running the join in this engine's worker, with the <video> fallback and sound
 * decoded on the page fed from here. Reached through `index.ts`; a page that joins nothing never
 * loads it.
 */
import { isToolError } from '@/lib/errors';
import { transfer, workerCallback } from '@/lib/worker';
import { completeFacts, elementVideo, playsInElement, withDetail, worker } from './client';
import {
  clipShownSize,
  concatAudioTarget,
  concatCanvas,
  concatFrameRate,
  ConcatRefusal,
  NO_CONCAT_CAPABILITIES,
  planConcat,
  planNeedsNoCodecs,
  type ConcatCapabilities,
  type ConcatClip,
  type ConcatPlan,
  type ConcatRequest,
} from './concat';
import { evenSize } from './geometry';
import { makeRequest } from './plan';
import { s } from './strings';
import type { PageFrame, PagePcm } from './transcode';
import type { SourceFacts } from './types';

/**
 * Reads what joining needs to know about one clip: its facts, as `inspectVideo` gives them, and
 * for an MP4 or MOV what its tables say about following another clip (`SpliceFacts`).
 */
export async function inspectClip(
  file: Blob,
  options: { signal?: AbortSignal } = {},
): Promise<ConcatClip> {
  const { facts, splice } = await worker.run((api) => api.inspectClip(file), options.signal);
  return { facts: await completeFacts(file, facts, options.signal), splice };
}

/**
 * A small still of a clip's first frame (a JPEG at most `maxSide` on its long side), or null
 * where this browser cannot show one. An MP4 or MOV is decoded in the worker from its first
 * sample; a file this engine cannot demux is asked of a <video>, if the browser plays it.
 */
export async function clipStill(
  file: Blob,
  clip: ConcatClip,
  options: { maxSide?: number; signal?: AbortSignal } = {},
): Promise<Blob | null> {
  const maxSide = options.maxSide ?? 160;
  if (clip.facts.demuxed) {
    return worker.run((api) => api.poster(file, maxSide), options.signal);
  }
  if (!playsInElement(file, clip.facts)) return null;
  const [{ openVideo, scaleSize }, { canvasToBlob, releaseCanvas }] = await Promise.all([
    import('@/engines/video-frames'),
    import('@/lib/files'),
  ]);
  const opened = await openVideo(file, { signal: options.signal });
  try {
    const size = scaleSize(opened, maxSide / Math.max(opened.width, opened.height));
    const canvas = await opened.frameAt(Math.min(0.5, opened.duration / 4), {
      ...size,
      signal: options.signal,
    });
    try {
      return await canvasToBlob(canvas, 'image/jpeg', 0.8);
    } finally {
      releaseCanvas(canvas);
    }
  } catch (error) {
    // A still is a nicety: a browser that will not give one leaves the clip without.
    if (options.signal?.aborted) throw error;
    return null;
  } finally {
    opened.close();
  }
}

/**
 * Asks this browser what it can do for joining these clips as `request` says: each clip's
 * decoders, and the encoders for the joined picture and sound (see `ConcatCapabilities`).
 */
export async function concatCapabilities(
  files: readonly Blob[],
  clips: readonly ConcatClip[],
  request: ConcatRequest,
  options: { signal?: AbortSignal } = {},
): Promise<ConcatCapabilities> {
  const canvas = concatCanvas(clips, request.size);
  const sound = request.audio === 'keep' ? concatAudioTarget(clips) : null;
  // The output as a file an encoder is asked about: its picture, its rate and its sound.
  const output: SourceFacts = {
    container: 'mp4',
    demuxed: false,
    notDemuxed: null,
    duration: null,
    size: 0,
    video: {
      ...elementVideo(evenSize(canvas.width), evenSize(canvas.height)),
      frameRate: concatFrameRate(clips),
    },
    audio: sound ? { codec: '', family: 'other', bitRate: null, ...sound } : null,
  };
  const plays = clips.map((clip, index) => {
    const file = files[index];
    return file ? playsInElement(file, clip.facts) : false;
  });
  return worker.run(
    (api) =>
      api.concatCapabilities(
        clips.map((clip) => clip.facts),
        plays,
        output,
        makeRequest(),
      ),
    options.signal,
  );
}

/**
 * Plans the joining of clips, asking the browser about its codecs only when the join needs them:
 * clips that match are copied, and that plan is made without asking.
 */
export async function prepareConcat(
  files: readonly Blob[],
  clips: readonly ConcatClip[],
  request: ConcatRequest,
  options: { signal?: AbortSignal } = {},
): Promise<ConcatPlan> {
  try {
    const plan = planConcat(clips, request, NO_CONCAT_CAPABILITIES);
    if (planNeedsNoCodecs(plan)) return plan;
  } catch (error) {
    if (!(error instanceof ConcatRefusal) || error.problem.code !== 'cannot-reencode') throw error;
  }
  const caps = await concatCapabilities(files, clips, request, options);
  return planConcat(clips, request, caps);
}

type ConcatRunOptions = {
  signal?: AbortSignal;
  /** How far along the whole job is, and which clip (from zero) is being worked on. */
  onProgress?: (fraction: number, clip: number) => void;
};

async function attemptConcat(
  files: readonly Blob[],
  clips: readonly ConcatClip[],
  plan: ConcatPlan,
  options: ConcatRunOptions,
): Promise<Blob> {
  const { signal } = options;
  type Reading = { next: () => Promise<PageFrame | null>; close: () => void };
  let reading: { clip: number; frames: Reading } | null = null;
  let closed = false;
  const closeReading = () => {
    reading?.frames.close();
    reading = null;
  };
  try {
    /** Opens one clip in a <video> and hands its frames over at the clip's fixed rate. */
    const open = async (index: number): Promise<Reading | null> => {
      if (closed || signal?.aborted) return null;
      const file = files[index];
      const clip = plan.clips[index];
      const source = clips[index];
      if (!file || !clip || !source) return null;
      const { openVideo } = await import('@/engines/video-frames');
      if (closed || signal?.aborted) return null;
      const opened = await openVideo(file, { signal });
      if (closed || signal?.aborted) {
        opened.close();
        return null;
      }
      const rate = Math.max(1, clip.rate);
      const times: number[] = [];
      // A last frame that would show for less than half its time is not taken.
      for (let k = 0; (k + 0.5) / rate < clip.length || k === 0; k += 1) {
        times.push(clip.zero + k / rate);
      }
      const frames = opened.frames(times, { ...clipShownSize(source), signal });
      return {
        async next() {
          if (closed || signal?.aborted) return null;
          const next = await frames.next();
          if (next.done || closed || signal?.aborted) return null;
          const bitmap = await createImageBitmap(next.value.canvas);
          if (closed || signal?.aborted) {
            bitmap.close();
            return null;
          }
          const frame: PageFrame = {
            bitmap,
            time: times[next.value.index] ?? next.value.time,
            duration: 1 / rate,
          };
          return transfer(frame, [bitmap]);
        },
        close() {
          try {
            void frames.return(undefined).catch(() => undefined);
          } catch {
            // Generator teardown may fail synchronously if already closed.
          }
          opened.close();
        },
      };
    };
    const needsFrames =
      plan.video.mode === 'encode' && plan.clips.some((clip) => clip.source === 'element');
    const nextFrame = async (index: number): Promise<PageFrame | null> => {
      if (closed || signal?.aborted) return null;
      if (reading?.clip !== index) {
        closeReading();
        const frames = await open(index);
        if (!frames) return null;
        if (closed || signal?.aborted) {
          frames.close();
          return null;
        }
        reading = { clip: index, frames };
      }
      const frame = await reading.frames.next();
      if (!frame) closeReading();
      return frame;
    };
    const sound = plan.audio.mode === 'encode' ? plan.audio : null;
    const needsPcm = sound !== null && plan.clips.some((clip) => clip.audio === 'pcm');
    const pcm = async (index: number): Promise<PagePcm | null> => {
      const file = files[index];
      const clip = plan.clips[index];
      if (!file || !clip || !sound) return null;
      const { decodeAudio } = await import('@/engines/audio-buffer');
      const audio = await decodeAudio(file, {
        sampleRate: sound.sampleRate,
        expectedSeconds: clips[index]?.facts.duration ?? undefined,
        signal,
      });
      const from = Math.max(0, Math.round(clip.zero * audio.sampleRate));
      const to = Math.round((clip.zero + clip.length) * audio.sampleRate);
      const channels = audio.channels.map((c) => c.slice(from, to));
      return transfer(
        { sampleRate: audio.sampleRate, channels },
        channels.map((c) => c.buffer as ArrayBuffer),
      );
    };
    const report = options.onProgress ?? (() => undefined);
    return await worker.run(
      (api) =>
        api.concat(
          [...files],
          plan,
          workerCallback(report),
          needsFrames ? workerCallback(nextFrame) : null,
          needsPcm ? workerCallback(pcm) : null,
        ),
      signal,
    );
  } catch (error) {
    throw withDetail(error);
  } finally {
    closed = true;
    closeReading();
  }
}

/**
 * Carries out a plan from `planConcat` on the files it was made for, in the same order, and
 * returns the joined file. The work runs in a worker; clips this engine cannot demux are read
 * from a <video> on the page, and sound the worker cannot decode is decoded here. Aborting stops
 * everything and frees it. An encoder that fails with the hardware preferred is tried once more
 * in software.
 */
export async function runVideoConcat(
  files: readonly Blob[],
  clips: readonly ConcatClip[],
  plan: ConcatPlan,
  options: ConcatRunOptions = {},
): Promise<Blob> {
  try {
    return await attemptConcat(files, clips, plan, options);
  } catch (error) {
    const retry =
      plan.video.mode === 'encode' &&
      plan.video.hardware &&
      isToolError(error) &&
      error.message === s.encodeFailed &&
      !options.signal?.aborted;
    if (!retry || plan.video.mode !== 'encode') throw error;
    const software = { ...plan, video: { ...plan.video, hardware: false } };
    return attemptConcat(files, clips, software, options);
  }
}
