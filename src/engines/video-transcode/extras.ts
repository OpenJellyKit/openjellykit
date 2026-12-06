/**
 * Planning for the optional parts of a request: repeating the clip, a boomerang, a change of the
 * sound's level and images drawn over the picture. Pure, like the rest of the planner: `planJob`
 * checks the request with `checkExtras`, adjusts it with `extrasRequest`, and finishes its plan
 * with `finishPlan`. A request that asks for none of them plans exactly as before.
 */
import { ToolError } from '@/lib/errors';
import { audioBitrate } from './codecs';
import { evenSize } from './geometry';
import { s } from './strings';
import type {
  AudioPlan,
  Capabilities,
  JobRequest,
  Plan,
  SourceFacts,
  VideoTrackFacts,
} from './types';

/** Most times a clip may be played in one file. */
export const MAX_REPEAT = 100;
/** Ceilings on a repeated result, which is assembled in memory: refused above, before reading. */
export const MAX_REPEAT_OUTPUT_BYTES = 512 * 1024 * 1024;
export const MAX_REPEAT_OUTPUT_SECONDS = 60 * 60;
/** Longest part of a video a boomerang is made from. */
export const BOOMERANG_MAX_SECONDS = 60;
/** Longest side of a boomerang's picture: larger ones are made smaller (`boomerang-scaled`). */
export const BOOMERANG_MAX_SIDE = 1280;
/** Memory for the decoded frames of one keyframe group, held to play it backwards. */
export const BOOMERANG_FRAME_BUDGET = 256 * 1024 * 1024;
/** Range of `audioGain`, in decibels. */
export const MIN_GAIN_DB = -40;
export const MAX_GAIN_DB = 30;
/** With the clipping guard on, a boost stops where the loudest sample reaches this (dBFS). */
export const GAIN_CEILING_DB = -1;
/** Most overlays one job draws. */
export const MAX_OVERLAYS = 100;

/** The repeat count a request asks for, or 1. */
export function repeatCount(request: Pick<JobRequest, 'repeat'>): number {
  return request.repeat ?? 1;
}

/** Whether a request asks for anything in this file. */
export function hasExtras(request: JobRequest): boolean {
  return (
    repeatCount(request) !== 1 ||
    request.boomerang === true ||
    (request.audioGain ?? 0) !== 0 ||
    (request.overlays?.length ?? 0) > 0
  );
}

/** Whether a request changes pixels beyond what `needsPixels` already looks at. */
export function extrasNeedPixels(request: JobRequest): boolean {
  return request.boomerang === true || (request.overlays?.length ?? 0) > 0;
}

/** Whether the sound can be left as it is (copied): no level change, not played backwards. */
export function soundUnchanged(request: JobRequest): boolean {
  return (request.audioGain ?? 0) === 0 && request.boomerang !== true;
}

/** Refuses a request whose optional parts are out of range, in words a person can act on. */
export function checkExtras(request: JobRequest): void {
  const count = repeatCount(request);
  if (!Number.isInteger(count) || count < 1 || count > MAX_REPEAT) {
    throw new ToolError(s.badRepeat(MAX_REPEAT));
  }
  const gain = request.audioGain ?? 0;
  if (!Number.isFinite(gain) || gain < MIN_GAIN_DB || gain > MAX_GAIN_DB) {
    throw new ToolError(s.badGain(MIN_GAIN_DB, MAX_GAIN_DB));
  }
  const overlays = request.overlays ?? [];
  if (overlays.length > MAX_OVERLAYS) throw new ToolError(s.tooManyOverlays(MAX_OVERLAYS));
  for (const o of overlays) {
    const numbers = [o.start, o.end, o.x, o.y, o.width, o.height];
    if (!numbers.every(Number.isFinite) || !(o.end > o.start) || !(o.width > 0 && o.height > 0)) {
      throw new ToolError(s.badOverlay);
    }
  }
  if (request.boomerang && (Math.abs(request.speed - 1) > 1e-9 || request.frameRate !== null)) {
    throw new ToolError(s.boomerangAlone);
  }
}

/**
 * The request as planned: a boomerang whose picture would be larger than `BOOMERANG_MAX_SIDE` on
 * its longer side is made smaller, keeping its shape, so that a group of its frames fits in memory.
 * `drawnSize` is the size the picture would be drawn at (`encodeGeometry` with everything baked).
 */
export function extrasRequest(
  request: JobRequest,
  drawnSize: (request: JobRequest) => { width: number; height: number },
): JobRequest {
  if (!request.boomerang) return request;
  const size = drawnSize(request);
  const side = Math.max(size.width, size.height);
  if (side <= BOOMERANG_MAX_SIDE) return request;
  const scale = BOOMERANG_MAX_SIDE / side;
  return {
    ...request,
    size: { width: evenSize(size.width * scale), height: evenSize(size.height * scale) },
  };
}

/**
 * The most seconds of a range that fall in one group of pictures (keyframe to keyframe): the
 * frames a backward pass holds at once.
 */
export function longestGroup(video: VideoTrackFacts, start: number, end: number): number {
  const keys = video.keyframes;
  if (keys.length === 0) return end - start;
  let longest = 0;
  for (let i = 0; i < keys.length; i += 1) {
    const from = Math.max(start, keys[i] ?? 0);
    const to = Math.min(end, keys[i + 1] ?? end);
    longest = Math.max(longest, to - from);
  }
  return longest;
}

/**
 * Finishes a plan for the optional parts of the request: the sound's level, overlays, repeat and
 * boomerang (lengths, sizes, ceilings and notes). Throws a `ToolError` in plain words for what
 * cannot be done here.
 */
export function finishPlan(
  base: Plan,
  facts: SourceFacts,
  request: JobRequest,
  asked: JobRequest,
  caps: Capabilities,
): Plan {
  if (!hasExtras(request)) return base;
  let plan: Plan = { ...base, notes: [...base.notes] };
  const gain = request.audioGain ?? 0;

  if (gain !== 0) {
    if (!facts.audio || request.audio === 'drop') throw new ToolError(s.noSoundForGain);
    let audio = plan.audio;
    if (audio.mode !== 'encode' && plan.container === 'mp4') {
      // No AAC encoder here: MP4 carries Opus too, and the picture can still be copied.
      const opus = opusPlan(facts, caps, request);
      if (opus) {
        audio = opus;
        plan.notes = plan.notes.filter((n) => n !== 'audio-not-encodable');
        plan.notes.push('audio-reencoded', 'audio-opus-in-mp4');
        plan.estimatedBytes += Math.round((opus.bitrate * plan.outputDuration) / 8);
      }
    }
    if (audio.mode !== 'encode') {
      throw new ToolError(s.cannotEncodeSound, { detail: s.cannotEncodeSoundDetail });
    }
    plan.audio = { ...audio, gain: { db: gain, guard: request.gainGuard ?? true } };
    plan.notes.push('audio-gain');
  }

  const overlays = request.overlays ?? [];
  if (overlays.length > 0 && plan.video.mode === 'encode') {
    plan.video = { ...plan.video, overlays };
    plan.notes.push('overlays');
  }

  const count = repeatCount(request);
  const boomerang = request.boomerang === true;
  if (count > 1 || boomerang) {
    const pass = plan.outputDuration;
    const video = facts.video;
    if (boomerang && video) {
      if (plan.source !== 'samples' || plan.video.mode !== 'encode') {
        throw new ToolError(s.boomerangNeedsIndex, { detail: s.boomerangNeedsIndexDetail });
      }
      if (plan.end - plan.start > BOOMERANG_MAX_SECONDS + 1e-6) {
        throw new ToolError(s.boomerangTooLong(BOOMERANG_MAX_SECONDS));
      }
      const group = longestGroup(video, plan.start, plan.end);
      const rate = video.frameRate ?? 30;
      const frameBytes = plan.video.width * plan.video.height * 4;
      if (Math.ceil(group * rate) * frameBytes > BOOMERANG_FRAME_BUDGET) {
        throw new ToolError(s.boomerangKeyframes((Math.round(group * 10) / 10).toString()), {
          detail: s.boomerangKeyframesDetail,
        });
      }
      if (request.size !== asked.size) plan.notes.push('boomerang-scaled');
      if (plan.audio.mode === 'encode') plan.notes.push('audio-reversed');
    }
    // A boomerang turns on its last frame and comes back to its second, so that it loops
    // without a stall: two frames shorter than twice the pass.
    const frame = 1 / (video?.frameRate ?? 30);
    const unit = boomerang ? Math.max(pass, 2 * pass - 2 * frame) : pass;
    const total = unit * count;
    const bytes = Math.round((plan.estimatedBytes * total) / Math.max(1e-6, pass));
    if (total > MAX_REPEAT_OUTPUT_SECONDS + 1e-6) {
      throw new ToolError(s.repeatTooLong(MAX_REPEAT_OUTPUT_SECONDS / 60), {
        detail: s.repeatTooLargeDetail,
      });
    }
    if (bytes > MAX_REPEAT_OUTPUT_BYTES) {
      throw new ToolError(s.repeatTooLarge(MAX_REPEAT_OUTPUT_BYTES / 1024 / 1024), {
        detail: s.repeatTooLargeDetail,
      });
    }
    plan = {
      ...plan,
      outputDuration: total,
      estimatedBytes: bytes,
      repeat: { count, boomerang, pass },
    };
    if (count > 1) plan.notes.push('repeat');
    if (boomerang) plan.notes.push('boomerang');
  }
  plan.lossless = plan.video.mode === 'copy' && plan.audio.mode !== 'encode';
  return plan;
}

/** Opus for an MP4, where the planner found no AAC encoder: null where there is no Opus either. */
function opusPlan(
  facts: SourceFacts,
  caps: Capabilities,
  request: JobRequest,
): Extract<AudioPlan, { mode: 'encode' }> | null {
  const encoder = caps.encodeAudio.opus;
  if (!encoder || !facts.audio) return null;
  const tempo = request.speed;
  return {
    mode: 'encode',
    codec: 'opus',
    codecString: encoder.codec,
    sampleRate: encoder.sampleRate,
    channels: encoder.channels,
    bitrate: audioBitrate(encoder.channels),
    tempo,
    ...(Math.abs(tempo - 1) > 1e-9
      ? { pitch: request.speedAudio === 'change-pitch' ? ('change' as const) : ('keep' as const) }
      : {}),
    from: facts.demuxed && caps.decodeAudio ? 'samples' : 'pcm',
  };
}
