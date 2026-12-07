/**
 * Video transcode engine: cut, rotate, mute and re-encode videos with the browser's own codecs
 * (WebCodecs) and small container libraries, with a lossless path that copies samples untouched.
 * `inspectVideo`, `videoCapabilities` and `runVideoJob` need a browser page; `planJob` and the
 * table, geometry and writing helpers run anywhere. See README.md.
 */
import { isToolError } from '@/lib/errors';
import { transfer, workerCallback } from '@/lib/worker';
import { completeFacts, playsInElement, withDetail, worker } from './client';
import { shownSize } from './geometry';
import { elementFrameTimes, NO_CAPABILITIES, planJob } from './plan';
import { s } from './strings';
import type { PageFrame, PagePcm } from './transcode';
import type { Capabilities, JobReport, JobRequest, Plan, SourceFacts } from './types';

export {
  AAC_CODEC,
  AVC_PROFILES,
  OPUS_CODEC,
  audioFamily,
  avcCodecString,
  avcLevel,
  bitrateFloor,
  chooseBitrate,
  copyableVideo,
  videoFamily,
  vp9CodecString,
} from './codecs';
export {
  CONCAT_AUDIO_SLACK,
  ConcatRefusal,
  DEFAULT_CONCAT_REQUEST,
  FIRST_SAMPLE_PROBE_BYTES,
  MAX_CONCAT_OUTPUT_BYTES,
  NO_CONCAT_CAPABILITIES,
  audioCopyObstacles,
  audioShortfall,
  clipLength,
  clipShownSize,
  clipTransform,
  concatAudioTarget,
  concatAudioTiming,
  concatCanvas,
  concatFrameRate,
  concatVideoTiming,
  copyObstacles,
  planConcat,
  planNeedsNoCodecs,
  spliceFacts,
  startsOnResetFrame,
  type ConcatAudioObstacle,
  type ConcatAudioPlan,
  type ConcatAudioTile,
  type ConcatCapabilities,
  type ConcatClip,
  type ConcatClipPlan,
  type ConcatNote,
  type ConcatObstacle,
  type ConcatPlan,
  type ConcatProblem,
  type ConcatRequest,
  type ConcatTiming,
  type ConcatVideoPlan,
  type SpliceFacts,
} from './concat';
export {
  clipStill,
  concatCapabilities,
  inspectClip,
  prepareConcat,
  runVideoConcat,
} from './concat-page';
export { runConcat, type ConcatIO } from './concat-run';
export { playbackMime } from './client';
export { demux, opusHeadFromDops, type Demuxed, type TrackSamples } from './demux';
export {
  BOOMERANG_FRAME_BUDGET,
  BOOMERANG_MAX_SECONDS,
  BOOMERANG_MAX_SIDE,
  GAIN_CEILING_DB,
  MAX_GAIN_DB,
  MAX_OVERLAYS,
  MAX_REPEAT,
  MAX_REPEAT_OUTPUT_BYTES,
  MAX_REPEAT_OUTPUT_SECONDS,
  MIN_GAIN_DB,
  longestGroup,
} from './extras';
export { decideGain, LevelChange } from './gain';
export {
  boomerangSpan,
  passShape,
  recordingSink,
  repeatAudioTiming,
  repeatVideoRange,
  repeatVideoTiming,
  type PassShape,
  type RepeatTiming,
} from './repeat';
export { clipFromEncoded, encodeClipInPage, syntheticClip, type EncodedClip } from './fixtures';
export { writeVideoFile, type RawSample } from './write';
export {
  addRotation,
  applyTransform,
  centredCrop,
  describeMatrix,
  evenRound,
  evenSize,
  fitCrop,
  fitSize,
  frameTransform,
  isQuarterTurn,
  matrixFromFixed,
  normalizeRotation,
  rectToCoded,
  rotateMatrix,
  rotationMatrix,
  shownSize,
} from './geometry';
export { runPlan, type JobIO } from './job';
export { proveVideoEncoder, PROOF_SECONDS, resetVideoProofs } from './capabilities';
export { DecodeOrder, type OrderedChunk } from './order';
export { STALL_SECONDS, stalledError, Watchdog, type Clock } from './watchdog';
export { bytesOf, mixChannels, until } from './transcode';
export { editBox, finishMp4, listBoxes, patchMoov, PieceWriter, type TrackEdits } from './mp4-out';
export {
  createSink,
  writableColorSpace,
  type AudioTrackSpec,
  type DecoderConfigMeta,
  type Sink,
  type VideoTrackSpec,
} from './mux';
export {
  DEFAULT_REQUEST,
  ELEMENT_FALLBACK_RATE,
  KEYFRAME_INTERVAL,
  MAX_OUTPUT_RATE,
  MAX_SPEED,
  MIN_SPEED,
  MIN_VIDEO_BITRATE,
  NO_CAPABILITIES,
  OVERHEAD_PER_SECOND,
  encodeGeometry,
  keyframeFor,
  makeRequest,
  needsPixels,
  outputChoices,
  outputFrameRate,
  planJob,
  planToSize,
  probeSize,
  elementFrameTimes,
  resolveRange,
  type OutputChoice,
} from './plan';
export {
  AUDIO_PREROLL,
  TIME_EPSILON,
  audioRange,
  copyTiming,
  editShown,
  editStart,
  frameSlots,
  keyframeAtOrBefore,
  keyframeTimes,
  makeTable,
  outputTime,
  presentationTime,
  tableEnd,
  videoRange,
  type CopyTiming,
  type EditEntry,
  type EditTiming,
  type SampleRange,
} from './timeline';
export type * from './types';

/**
 * Reads what the planner needs about a file: its index in a worker, and, where the index does not
 * give a picture size or a length (browser recordings, AVI, MPEG-TS), what a <video> reports.
 * Throws a `ToolError` in plain words for a file with no picture or one nothing here can read.
 */
export async function inspectVideo(
  file: Blob,
  options: { signal?: AbortSignal } = {},
): Promise<SourceFacts> {
  const facts = await worker.run((api) => api.inspect(file), options.signal);
  return completeFacts(file, facts, options.signal);
}

/** Asks this browser what it can do for this file and request (see `Capabilities`). */
export async function videoCapabilities(
  file: Blob,
  facts: SourceFacts,
  request: JobRequest,
  options: { signal?: AbortSignal } = {},
): Promise<Capabilities> {
  const plays = playsInElement(file, facts);
  return worker.run((api) => api.capabilities(facts, request, plays), options.signal);
}

async function pagePcm(
  file: Blob,
  facts: SourceFacts,
  plan: Plan,
  signal?: AbortSignal,
): Promise<PagePcm | null> {
  if (plan.audio.mode !== 'encode') return null;
  const { decodeAudio } = await import('@/engines/audio-buffer');
  const audio = await decodeAudio(file, {
    sampleRate: plan.audio.sampleRate,
    expectedSeconds: facts.duration ?? undefined,
    signal,
  });
  const from = Math.max(0, Math.round(plan.start * audio.sampleRate));
  const to = Math.round(plan.end * audio.sampleRate);
  return { sampleRate: audio.sampleRate, channels: audio.channels.map((c) => c.slice(from, to)) };
}

type RunOptions = {
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
  /** What the job measured, such as the level a boost reached (`JobReport`). */
  onReport?: (report: JobReport) => void;
};

async function attempt(
  file: Blob,
  facts: SourceFacts,
  plan: Plan,
  options: RunOptions,
): Promise<Blob> {
  const { signal } = options;
  let close = () => undefined as void;
  try {
    const pcm =
      plan.audio.mode === 'encode' && plan.audio.from === 'pcm'
        ? await pagePcm(file, facts, plan, signal)
        : null;
    let nextFrame: (() => Promise<PageFrame | null>) | null = null;
    if (plan.source === 'element' && plan.video.mode === 'encode') {
      const { openVideo } = await import('@/engines/video-frames');
      const opened = await openVideo(file, { signal });
      close = () => opened.close();
      // A repeat is read once; its frames are timed by one pass.
      const pass = plan.repeat ? { ...plan, outputDuration: plan.repeat.pass } : plan;
      const { rate, times } = elementFrameTimes(pass);
      const shown = facts.video
        ? shownSize(facts.video.width, facts.video.height, facts.video.rotation)
        : opened;
      const frames = opened.frames(times, { width: shown.width, height: shown.height, signal });
      nextFrame = async () => {
        const next = await frames.next();
        if (next.done) return null;
        const bitmap = await createImageBitmap(next.value.canvas);
        const frame: PageFrame = {
          bitmap,
          time: times[next.value.index] ?? next.value.time,
          duration: 1 / rate,
        };
        return transfer(frame, [bitmap]);
      };
    }
    const report = options.onProgress ?? (() => undefined);
    return await worker.run(
      (api) =>
        api.run(
          file,
          facts,
          plan,
          workerCallback(report),
          nextFrame ? workerCallback(nextFrame) : null,
          pcm
            ? transfer(
                pcm,
                pcm.channels.map((c) => c.buffer as ArrayBuffer),
              )
            : null,
          options.onReport ? workerCallback(options.onReport) : null,
        ),
      signal,
    );
  } catch (error) {
    throw withDetail(error);
  } finally {
    close();
  }
}

/**
 * Plans a job, asking the browser about its codecs only when the job needs them: a lossless plan
 * (mute, rotation setting, fast cut of an MP4) is made without asking.
 */
export async function prepareJob(
  file: Blob,
  facts: SourceFacts,
  request: JobRequest,
  options: { signal?: AbortSignal } = {},
): Promise<Plan> {
  try {
    const plan = planJob(facts, request, NO_CAPABILITIES);
    if (plan.lossless && !plan.notes.includes('audio-not-encodable')) return plan;
  } catch (error) {
    const needsCodecs =
      isToolError(error) &&
      (error.message === s.cannotReencode ||
        error.message === s.cannotDecode ||
        error.message === s.cannotEncodeSound);
    if (!needsCodecs) throw error;
  }
  const caps = await videoCapabilities(file, facts, request, options);
  return planJob(facts, request, caps);
}

/**
 * Carries out a plan from `planJob` and returns the new file. The work runs in a worker; the
 * <video> fallback and sound decoded on the page feed it from here. Aborting stops everything and
 * frees it. An encoder that fails with the hardware preferred is tried once more in software.
 */
export async function runVideoJob(
  file: Blob,
  facts: SourceFacts,
  plan: Plan,
  options: RunOptions = {},
): Promise<Blob> {
  try {
    return await attempt(file, facts, plan, options);
  } catch (error) {
    const retry =
      plan.video.mode === 'encode' &&
      plan.video.hardware &&
      plan.source === 'samples' &&
      isToolError(error) &&
      error.message === s.encodeFailed &&
      !options.signal?.aborted;
    if (!retry || plan.video.mode !== 'encode') throw error;
    return attempt(file, facts, { ...plan, video: { ...plan.video, hardware: false } }, options);
  }
}
