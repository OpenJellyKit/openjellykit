/**
 * The planner: from what a file is, what is asked and what the browser can do, decide how the job
 * runs (copy or re-encode, which source path, which codecs, sizes, bit rates and timing) and say
 * why, as notes a tool can word. Pure: it runs in Node tests across capability sets.
 */
import { ToolError } from '@/lib/errors';
import { audioBitrate, bitrateFloor, chooseBitrate, copyableVideo } from './codecs';
import { checkExtras, extrasNeedPixels, extrasRequest, finishPlan, soundUnchanged } from './extras';
import { addRotation, evenSize, frameTransform, rotateMatrix, rotationMatrix } from './geometry';
import { s } from './strings';
import { TIME_EPSILON } from './timeline';
import type {
  AudioPlan,
  Capabilities,
  FrameTransform,
  JobRequest,
  OutputContainer,
  Plan,
  PlanNote,
  Rotation,
  SourceFacts,
  VideoEncodeCodec,
  VideoTrackFacts,
} from './types';

/** Seconds between keyframes in re-encoded video, so a later cut or seek never waits long. */
export const KEYFRAME_INTERVAL = 2;
/** Frames per second taken from a playing <video> when the file does not say its rate. */
export const ELEMENT_FALLBACK_RATE = 30;
/** The most frames per second taken from a playing <video>: each one is a seek. */
export const ELEMENT_MAX_RATE = 60;
/** Bytes a container adds per second of output, roughly: indexes and headers. */
export const OVERHEAD_PER_SECOND = 600;
/** Frames per second a speed-up may reach before frames are dropped (unless the source is faster). */
export const MAX_OUTPUT_RATE = 60;
/** Slowest and fastest playback speeds a job accepts (the sound's limits too). */
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;
/** The lowest video bit rate `planToSize` will plan: below it nothing recognisable is left. */
export const MIN_VIDEO_BITRATE = 50_000;
/** Share of the bits left for the picture that `planToSize` aims at: encoders overshoot a little. */
const TARGET_MARGIN = 0.95;

/** A browser that can do nothing but copy: plans that need no codec work with it. */
export const NO_CAPABILITIES: Capabilities = {
  webCodecs: false,
  decodeVideo: false,
  decodeAudio: false,
  playsInElement: false,
  encodeVideo: {},
  encodeAudio: {},
};

export const DEFAULT_REQUEST: JobRequest = {
  start: 0,
  end: null,
  cut: 'exact',
  audio: 'keep',
  rotate: 0,
  flip: 'none',
  bakeRotation: false,
  size: null,
  crop: null,
  frameRate: null,
  videoBitrate: null,
  speed: 1,
  speedAudio: 'keep-pitch',
  container: 'auto',
  videoCodec: 'auto',
  reencode: false,
};

export function makeRequest(changes: Partial<JobRequest> = {}): JobRequest {
  return { ...DEFAULT_REQUEST, ...changes };
}

/** The part of the video a request covers, checked: `[start, end)` in seconds. */
export function resolveRange(
  duration: number,
  request: Pick<JobRequest, 'start' | 'end'>,
): { start: number; end: number } {
  const start = Math.max(0, Number.isFinite(request.start) ? request.start : 0);
  if (start >= duration - TIME_EPSILON) throw new ToolError(s.startPastEnd);
  const asked = request.end === null || !Number.isFinite(request.end) ? duration : request.end;
  const end = Math.min(duration, asked);
  if (end <= start + TIME_EPSILON) throw new ToolError(s.emptyRange);
  return { start, end };
}

/** Whether a request changes pixels or timing, so the picture must be re-encoded. */
export function needsPixels(request: JobRequest): boolean {
  return (
    request.flip !== 'none' ||
    request.bakeRotation ||
    request.size !== null ||
    request.crop !== null ||
    request.frameRate !== null ||
    request.videoBitrate !== null ||
    Math.abs(request.speed - 1) > 1e-9 ||
    request.container === 'webm' ||
    request.reencode ||
    extrasNeedPixels(request)
  );
}

/**
 * The output frame rate for a re-encode, or null to keep every frame's own timing. A rate asked
 * for only ever lowers it (frames are dropped by timestamp, never repeated): one at or above the
 * source's rate after the speed change keeps every frame (`kept`). A speed-up that would pass
 * `MAX_OUTPUT_RATE` (or the source's own rate, if higher) is held there (`capped`).
 */
export function outputFrameRate(
  sourceRate: number | null,
  request: Pick<JobRequest, 'frameRate' | 'speed'>,
): { rate: number | null; kept: boolean; capped: boolean } {
  const speed = request.speed > 0 ? request.speed : 1;
  const source = sourceRate && sourceRate > 0 ? sourceRate : null;
  const ceiling = Math.max(MAX_OUTPUT_RATE, source ?? 0);
  const retimed = source === null ? null : source * speed;
  const tooFast = retimed !== null && retimed > ceiling + 0.01;
  const asked = request.frameRate;
  if (asked !== null && asked > 0) {
    if (retimed !== null && asked >= retimed - 0.01) {
      return { rate: tooFast ? ceiling : null, kept: true, capped: tooFast };
    }
    return { rate: Math.min(asked, ceiling), kept: false, capped: false };
  }
  return { rate: tooFast ? ceiling : null, kept: false, capped: tooFast };
}

/** The keyframe a fast cut at `time` starts from: the latest at or before it, else the first. */
export function keyframeFor(keyframes: readonly number[], time: number): number {
  let best: number | null = null;
  for (const t of keyframes)
    if (t <= time + TIME_EPSILON) best = best === null ? t : Math.max(best, t);
  return best ?? keyframes[0] ?? 0;
}

function codedSize(video: VideoTrackFacts, source: 'samples' | 'element') {
  // A <video> element hands over frames already turned the way the file says to show them.
  if (source === 'element' && (video.rotation === 90 || video.rotation === 270)) {
    return { width: video.height, height: video.width, rotation: 0 as Rotation };
  }
  return {
    width: video.width,
    height: video.height,
    rotation: source === 'element' ? (0 as Rotation) : video.rotation,
  };
}

/**
 * The output picture of a re-encode: its size, the drawing that makes each frame (null when the
 * decoded frames can go to the encoder as they are), and the rotation written as a setting.
 * Turning, mirroring, cropping and scaling are baked into the pixels; so is the file's own
 * rotation whenever anything else is drawn, or when the output (WebM) has no rotation setting.
 */
export function encodeGeometry(
  video: VideoTrackFacts,
  request: JobRequest,
  source: 'samples' | 'element',
  container: OutputContainer,
): { width: number; height: number; transform: FrameTransform | null; rotation: Rotation } {
  const coded = codedSize(video, source);
  const draw =
    request.bakeRotation ||
    request.flip !== 'none' ||
    request.crop !== null ||
    request.size !== null ||
    container === 'webm' ||
    extrasNeedPixels(request);
  if (draw) {
    const transform = frameTransform({
      width: coded.width,
      height: coded.height,
      sourceRotation: coded.rotation,
      rotate: request.rotate,
      flip: request.flip,
      crop: request.crop,
      size: request.size,
    });
    return { width: transform.width, height: transform.height, transform, rotation: 0 };
  }
  const rotation = addRotation(coded.rotation, request.rotate);
  const width = evenSize(coded.width);
  const height = evenSize(coded.height);
  const transform =
    width === coded.width && height === coded.height
      ? null
      : frameTransform({
          width: coded.width,
          height: coded.height,
          sourceRotation: 0,
          rotate: 0,
          flip: 'none',
          crop: null,
          size: { width, height },
        });
  return { width, height, transform, rotation };
}

/** The size to ask encoders about before a container is chosen: the turned, drawn picture. */
export function probeSize(
  video: VideoTrackFacts,
  request: JobRequest,
): { width: number; height: number; frameRate: number } {
  const g = drawnSize(
    video,
    extrasRequest(request, (r) => drawnSize(video, r)),
  );
  return { width: g.width, height: g.height, frameRate: nominalRate(video, request) };
}

function drawnSize(video: VideoTrackFacts, request: JobRequest) {
  return encodeGeometry(video, { ...request, bakeRotation: true }, 'samples', 'webm');
}

function nominalRate(video: VideoTrackFacts, request: JobRequest): number {
  const speed = request.speed > 0 ? request.speed : 1;
  const rate =
    outputFrameRate(video.frameRate, request).rate ??
    (video.frameRate ?? ELEMENT_FALLBACK_RATE) * speed;
  return Math.max(1, Math.min(240, Math.round(rate * 1000) / 1000));
}

function sourceBits(facts: SourceFacts): number {
  const known = (facts.video?.bitRate ?? 0) + (facts.audio?.bitRate ?? 0);
  if (known > 0) return known;
  return facts.duration ? (facts.size * 8) / facts.duration : 0;
}

function copyAudioFits(facts: SourceFacts): boolean {
  return facts.audio?.family === 'aac' || facts.audio?.family === 'opus';
}

/**
 * Decides how a job runs. Throws a `ToolError` that names what still works when this browser
 * cannot do what is asked.
 */
export function planJob(facts: SourceFacts, asked: JobRequest, caps: Capabilities): Plan {
  const video = facts.video;
  if (!video) throw new ToolError(s.noVideo);
  checkExtras(asked);
  const request = extrasRequest(asked, (r) => drawnSize(video, r));
  if (facts.duration === null || !(facts.duration > 0)) throw new ToolError(s.damaged);
  if (!(request.speed >= MIN_SPEED - 1e-9 && request.speed <= MAX_SPEED + 1e-9)) {
    throw new ToolError(s.badSpeed);
  }
  const range = resolveRange(facts.duration, request);
  const notes: PlanNote[] = [];
  const wantAudio = request.audio === 'keep' && facts.audio !== null;
  const pixels = needsPixels(request);
  const keyframe = keyframeFor(video.keyframes, range.start);
  // Nothing is shown before the first keyframe (a file without an edit list, or one whose
  // picture starts after a short delay), so a start at or before it needs no re-encoding.
  const firstKeyframe = video.keyframes[0];
  const onKeyframe =
    Math.abs(keyframe - range.start) <= TIME_EPSILON ||
    (firstKeyframe !== undefined && range.start <= firstKeyframe + TIME_EPSILON);

  const wanted: VideoEncodeCodec | null = request.videoCodec === 'auto' ? null : request.videoCodec;
  let copy =
    facts.demuxed &&
    copyableVideo(video.family) &&
    !pixels &&
    (wanted === null || wanted === video.family);
  if (copy && !onKeyframe && request.cut === 'exact') copy = false;

  if (copy) {
    const start = onKeyframe ? range.start : keyframe;
    notes.push('copy');
    if (range.start > TIME_EPSILON) notes.push(onKeyframe ? 'start-on-keyframe' : 'start-moved');
    if (request.rotate !== 0) notes.push('rotation-setting');
    let audio: AudioPlan;
    if (!wantAudio) audio = { mode: 'drop', why: facts.audio ? 'asked' : 'none' };
    else if (copyAudioFits(facts) && soundUnchanged(request)) {
      audio = { mode: 'copy' };
      notes.push('audio-copied');
    } else {
      const from = caps.decodeAudio ? 'samples' : 'pcm';
      audio = encodeAudioPlan(facts, caps, 'mp4', from, 1, 'keep', notes);
    }
    const length = range.end - start;
    const bits = (video.bitRate ?? 0) + (audio.mode === 'copy' ? (facts.audio?.bitRate ?? 0) : 0);
    const rate =
      bits > 0
        ? bits + (audio.mode === 'encode' ? audio.bitrate : 0)
        : sourceBits(facts) * (audio.mode === 'drop' && facts.audio ? 0.9 : 1);
    const plan: Plan = {
      container: 'mp4',
      mime: 'video/mp4',
      extension: 'mp4',
      source: 'samples',
      video: {
        mode: 'copy',
        matrix: rotateMatrix(video.matrix ?? rotationMatrix(video.rotation), request.rotate),
      },
      audio,
      start,
      end: range.end,
      requestedStart: range.start,
      lossless: audio.mode !== 'encode',
      outputDuration: length,
      estimatedBytes: Math.round((rate * length) / 8 + OVERHEAD_PER_SECOND * length),
      notes,
    };
    return finishPlan(plan, facts, request, asked, caps);
  }

  // Re-encoding from here on.
  if (!onKeyframe && request.cut === 'exact' && !pixels) notes.push('exact-cut');
  if (request.flip !== 'none') notes.push('flip');
  if (request.bakeRotation) notes.push('bake');
  if (request.size || request.crop) notes.push('resize');
  if (request.frameRate !== null || Math.abs(request.speed - 1) > 1e-9) notes.push('retime');
  const timing = outputFrameRate(video.frameRate, request);
  if (timing.kept) notes.push('frame-rate-kept');
  if (timing.capped) notes.push('frame-rate-capped');
  if (!facts.demuxed) notes.push(facts.notDemuxed === 'fragmented' ? 'fragmented' : 'not-mp4');
  else if (!copyableVideo(video.family) && !pixels) notes.push('codec-not-copyable');

  const hasAvc = Boolean(caps.encodeVideo.avc);
  const vp: VideoEncodeCodec | null = caps.encodeVideo.vp9
    ? 'vp9'
    : caps.encodeVideo.vp8
      ? 'vp8'
      : null;
  if (!caps.webCodecs || (!hasAvc && !vp)) {
    if (caps.webCodecs && caps.encoderFailedTest) {
      throw new ToolError(s.cannotReencode, { detail: s.encoderFailedTestDetail });
    }
    if (caps.webCodecs) {
      const size = probeSize(video, request);
      throw new ToolError(s.cannotEncodeSize(size.width, size.height), {
        detail: s.cannotEncodeSizeDetail,
      });
    }
    throw new ToolError(s.cannotReencode, { detail: s.cannotReencodeDetail });
  }
  if (wanted && !caps.encodeVideo[wanted]) {
    throw new ToolError(s.noEncoder(wanted), { detail: s.noEncoderDetail });
  }
  const source: 'samples' | 'element' =
    facts.demuxed && caps.decodeVideo ? 'samples' : caps.playsInElement ? 'element' : 'samples';
  if (!(facts.demuxed && caps.decodeVideo) && !caps.playsInElement) {
    throw new ToolError(s.cannotDecode, { detail: s.cannotDecodeDetail });
  }
  if (source === 'element') notes.push('slow-source');

  const tempo = request.speed;
  const audioCopy =
    wantAudio &&
    facts.demuxed &&
    Math.abs(tempo - 1) < 1e-9 &&
    copyAudioFits(facts) &&
    soundUnchanged(request);
  const mp4Audio = !wantAudio || audioCopy || Boolean(caps.encodeAudio.aac);
  const webmAudio = !wantAudio || Boolean(caps.encodeAudio.opus);
  let container: OutputContainer;
  if (wanted) container = wanted === 'avc' ? 'mp4' : 'webm';
  else if (request.container === 'mp4' && hasAvc) container = 'mp4';
  else if (request.container === 'webm' && vp) container = 'webm';
  else if (hasAvc && mp4Audio) container = 'mp4';
  else if (vp && webmAudio) container = 'webm';
  else container = hasAvc ? 'mp4' : 'webm';
  if (container === 'webm') notes.push('webm-output');

  const audioFrom: 'samples' | 'pcm' = facts.demuxed && caps.decodeAudio ? 'samples' : 'pcm';
  let audio: AudioPlan;
  if (!wantAudio) audio = { mode: 'drop', why: facts.audio ? 'asked' : 'none' };
  else if (container === 'mp4' && audioCopy) {
    audio = { mode: 'copy' };
    notes.push('audio-copied');
  } else {
    const pitch = request.speedAudio === 'change-pitch' ? 'change' : 'keep';
    audio = encodeAudioPlan(facts, caps, container, audioFrom, tempo, pitch, notes);
  }

  const codec: VideoEncodeCodec = wanted ?? (container === 'mp4' ? 'avc' : (vp ?? 'vp8'));
  const encoder = caps.encodeVideo[codec];
  const geometry = encodeGeometry(video, request, source, container);
  const rate = nominalRate(video, request);
  // From a playing <video> frames are taken at a fixed rate: the source's (at most
  // ELEMENT_MAX_RATE) carried through the speed change, so slowing down never repeats a frame.
  const elementRate = Math.min(ELEMENT_MAX_RATE, video.frameRate ?? ELEMENT_FALLBACK_RATE);
  const fixedRate =
    source === 'element'
      ? Math.max(
          1,
          Math.min(
            timing.rate ?? Infinity,
            elementRate * request.speed,
            Math.max(MAX_OUTPUT_RATE, elementRate),
          ),
        )
      : timing.rate;
  const bitrate =
    request.videoBitrate ??
    chooseBitrate({
      sourceBitRate: video.bitRate,
      sourceWidth: video.width,
      sourceHeight: video.height,
      sourceRate: video.frameRate,
      width: geometry.width,
      height: geometry.height,
      frameRate: rate,
    });
  const length = (range.end - range.start) / tempo;
  const audioBits =
    audio.mode === 'encode'
      ? audio.bitrate
      : audio.mode === 'copy'
        ? (facts.audio?.bitRate ?? 128_000)
        : 0;
  const plan: Plan = {
    container,
    mime: container === 'mp4' ? 'video/mp4' : 'video/webm',
    extension: container,
    source,
    video: {
      mode: 'encode',
      codec,
      codecString: encoder?.codec ?? codec,
      width: geometry.width,
      height: geometry.height,
      bitrate,
      frameRate: fixedRate,
      nominalRate: fixedRate ?? rate,
      keyframeInterval: KEYFRAME_INTERVAL,
      hardware: encoder?.hardware ?? false,
      transform: geometry.transform,
      rotation: container === 'mp4' ? geometry.rotation : 0,
    },
    audio,
    start: range.start,
    end: range.end,
    requestedStart: range.start,
    lossless: false,
    outputDuration: length,
    estimatedBytes: Math.round(((bitrate + audioBits) * length) / 8 + OVERHEAD_PER_SECOND * length),
    notes,
  };
  return finishPlan(plan, facts, request, asked, caps);
}

function encodeAudioPlan(
  facts: SourceFacts,
  caps: Capabilities,
  container: OutputContainer,
  from: 'samples' | 'pcm',
  tempo: number,
  pitch: 'keep' | 'change',
  notes: PlanNote[],
): AudioPlan {
  const codec = container === 'mp4' ? 'aac' : 'opus';
  const encoder = caps.encodeAudio[codec];
  const decodable = from === 'pcm' || caps.decodeAudio || !facts.demuxed;
  if (!encoder || !decodable || !facts.audio) {
    notes.push('audio-not-encodable');
    return { mode: 'drop', why: 'cannot-encode' };
  }
  notes.push('audio-reencoded');
  return {
    mode: 'encode',
    codec,
    codecString: encoder.codec,
    sampleRate: encoder.sampleRate,
    channels: encoder.channels,
    bitrate: audioBitrate(encoder.channels),
    tempo,
    ...(Math.abs(tempo - 1) > 1e-9 ? { pitch } : {}),
    from,
  };
}

/**
 * The source times at which frames are taken from a playing <video> for an element-source plan,
 * and how many a second of source that is. The output's fixed rate counts frames per second of
 * output, and a second of output spans `speed` seconds of source, so the source is sampled at
 * the output rate divided by the speed: one seek per output frame, at most `ELEMENT_MAX_RATE`.
 */
export function elementFrameTimes(plan: Plan): { rate: number; times: number[] } {
  const outputRate = plan.video.mode === 'encode' ? (plan.video.frameRate ?? 30) : 30;
  const speed = (plan.end - plan.start) / Math.max(1e-6, plan.outputDuration);
  const rate = Math.min(ELEMENT_MAX_RATE, outputRate / Math.max(1e-6, speed));
  const times: number[] = [];
  for (let k = 0; plan.start + k / rate < plan.end - 1e-6; k += 1)
    times.push(plan.start + k / rate);
  return { rate, times };
}

/**
 * Plans a re-encode whose file should come out near `targetBytes`. The sound is planned first
 * (copied, re-encoded or dropped, as `planJob` decides); the picture gets what is left after the
 * sound and the container, less a small margin because encoders overshoot. `videoBitrate` is
 * what the picture gets; `poor` says it is below `bitrateFloor` for the output's size and rate.
 * Throws a `ToolError` naming the smallest size that could work when not even
 * `MIN_VIDEO_BITRATE` fits.
 */
export function planToSize(
  facts: SourceFacts,
  request: JobRequest,
  caps: Capabilities,
  targetBytes: number,
): { plan: Plan; videoBitrate: number; poor: boolean } {
  const first = planJob(facts, { ...request, videoBitrate: MIN_VIDEO_BITRATE }, caps);
  const length = first.outputDuration;
  const audioBits =
    first.audio.mode === 'encode'
      ? first.audio.bitrate
      : first.audio.mode === 'copy'
        ? (facts.audio?.bitRate ?? 128_000)
        : 0;
  const total = Number.isFinite(targetBytes) && targetBytes > 0 ? (targetBytes * 8) / length : 0;
  const videoBitrate = Math.floor((total - audioBits - OVERHEAD_PER_SECOND * 8) * TARGET_MARGIN);
  if (videoBitrate < MIN_VIDEO_BITRATE) {
    const smallest =
      ((MIN_VIDEO_BITRATE / TARGET_MARGIN + audioBits) * length) / 8 + OVERHEAD_PER_SECOND * length;
    // Megabytes as the site counts them everywhere (1 MB = 1,048,576 bytes), rounded up.
    const megabytes = Math.ceil((smallest / 1_048_576) * 10) / 10;
    throw new ToolError(s.targetTooSmall(megabytes.toFixed(1)), {
      detail: s.targetTooSmallDetail,
    });
  }
  const plan = planJob(facts, { ...request, videoBitrate }, caps);
  if (plan.video.mode !== 'encode') return { plan, videoBitrate, poor: false };
  const poor =
    videoBitrate < bitrateFloor(plan.video.width, plan.video.height, plan.video.nominalRate);
  return { plan, videoBitrate, poor };
}

/** One output format a converter can offer, and whether this browser can make it. */
export type OutputChoice = {
  codec: VideoEncodeCodec;
  container: OutputContainer;
  available: boolean;
  /** Why not, when not: no WebCodecs, no encoder for this codec here, or the picture is unreadable. */
  why: 'no-webcodecs' | 'no-encoder' | 'cannot-decode' | null;
  /** What happens to the sound, when available. */
  audio: AudioPlan['mode'] | null;
  /** The sound would be lost because this browser cannot encode it for this container. */
  soundLost: boolean;
};

/**
 * Which of H.264 (MP4), VP9 and VP8 (WebM) this browser can re-encode this file to, judged from
 * `caps` and the planner, and why each one it cannot make is out.
 */
export function outputChoices(
  facts: SourceFacts,
  request: JobRequest,
  caps: Capabilities,
): OutputChoice[] {
  const codecs: VideoEncodeCodec[] = ['avc', 'vp9', 'vp8'];
  return codecs.map((codec) => {
    const container: OutputContainer = codec === 'avc' ? 'mp4' : 'webm';
    const out = (why: OutputChoice['why']): OutputChoice => ({
      codec,
      container,
      available: false,
      why,
      audio: null,
      soundLost: false,
    });
    if (!caps.webCodecs) return out('no-webcodecs');
    if (!caps.encodeVideo[codec]) return out('no-encoder');
    try {
      const plan = planJob(facts, { ...request, videoCodec: codec, reencode: true }, caps);
      return {
        codec,
        container,
        available: true,
        why: null,
        audio: plan.audio.mode,
        soundLost: plan.notes.includes('audio-not-encodable'),
      };
    } catch (error) {
      if (error instanceof ToolError && error.message === s.cannotDecode) {
        return out('cannot-decode');
      }
      throw error;
    }
  });
}
