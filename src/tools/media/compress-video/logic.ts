import {
  fitSize,
  makeRequest,
  MIN_VIDEO_BITRATE,
  outputFrameRate,
  planJob,
  planToSize,
  shownSize,
  type Capabilities,
  type JobRequest,
  type Plan,
  type SourceFacts,
} from '@/engines/video-transcode';
import { baseName } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** Bytes in one of the megabytes the size fields take, as the site counts them everywhere. */
export const MB = 1024 * 1024;

type Preset = 'smaller' | 'balanced' | 'better';

/**
 * Each preset gives the picture a share of the source's own bit rate (scaled to the new size and
 * rate), never more than a ceiling in bits per pixel: so a bloated phone video shrinks a lot and
 * a tightly compressed one is not inflated.
 */
export const PRESETS: Record<Preset, { share: number; bitsPerPixel: number }> = {
  smaller: { share: 0.3, bitsPerPixel: 0.05 },
  balanced: { share: 0.5, bitsPerPixel: 0.08 },
  better: { share: 0.7, bitsPerPixel: 0.12 },
};

/** The source picture's bits per second: from the index, or the file's size less the sound. */
export function sourceVideoBits(facts: SourceFacts): number | null {
  if (facts.video?.bitRate && facts.video.bitRate > 0) return facts.video.bitRate;
  if (!facts.duration || facts.duration <= 0) return null;
  const sound = facts.audio ? (facts.audio.bitRate ?? 128_000) : 0;
  const bits = (facts.size * 8) / facts.duration - sound;
  return bits > 0 ? bits : null;
}

/** The picture as players show it. */
export function shownOf(facts: SourceFacts): { width: number; height: number } {
  const video = facts.video;
  return video ? shownSize(video.width, video.height, video.rotation) : { width: 0, height: 0 };
}

/** The size and frame-rate caps as an engine request (no bit rate yet). */
export function shapeRequest(facts: SourceFacts, options: Options): JobRequest {
  const shown = shownOf(facts);
  let size: JobRequest['size'] = null;
  if (options.maxSide !== 'keep' && shown.width > 0) {
    const side = Number(options.maxSide);
    const fitted = fitSize(
      shown,
      shown.width >= shown.height ? { width: null, height: side } : { width: side, height: null },
    );
    if (!fitted.limited && (fitted.width !== shown.width || fitted.height !== shown.height)) {
      size = { width: fitted.width, height: fitted.height };
    }
  }
  const frameRate = options.maxRate === 'keep' ? null : Number(options.maxRate);
  return makeRequest({ size, frameRate });
}

/** The output picture's size and frame rate for a request. */
export function outputShape(
  facts: SourceFacts,
  request: JobRequest,
): { width: number; height: number; frameRate: number } {
  const { width, height } = request.size ?? shownOf(facts);
  const source = facts.video?.frameRate ?? null;
  const frameRate = outputFrameRate(source, request).rate ?? source ?? 30;
  return { width, height, frameRate };
}

/** The video bit rate for a preset, from the source's and the output's shape. */
export function presetBitrate(facts: SourceFacts, request: JobRequest, preset: Preset): number {
  const out = outputShape(facts, request);
  const { share, bitsPerPixel } = PRESETS[preset];
  const ceiling = out.width * out.height * Math.max(1, out.frameRate) * bitsPerPixel;
  const source = sourceVideoBits(facts);
  const video = facts.video;
  let bitrate = ceiling;
  if (source !== null && video) {
    const shown = shownOf(facts);
    const area = (out.width * out.height) / Math.max(1, shown.width * shown.height);
    const rate = video.frameRate ? Math.min(1, out.frameRate / video.frameRate) : 1;
    bitrate = Math.min(source * area * rate * share, ceiling);
  }
  return Math.max(MIN_VIDEO_BITRATE, Math.round(bitrate));
}

export type Compression = { plan: Plan; poor: boolean; targetBytes: number | null };

/** Plans the compression for these options. Throws a `ToolError` the person can act on. */
export function planCompression(
  facts: SourceFacts,
  options: Options,
  caps: Capabilities,
): Compression {
  const request = shapeRequest(facts, options);
  if (options.mode === 'size') {
    const targetBytes = Math.round(options.targetMb * MB);
    const { plan, poor } = planToSize(facts, request, caps, targetBytes);
    return { plan, poor, targetBytes };
  }
  const videoBitrate = presetBitrate(facts, request, options.mode);
  return {
    plan: planJob(facts, { ...request, videoBitrate }, caps),
    poor: false,
    targetBytes: null,
  };
}

/** "Holiday.MOV" -> "Holiday-compressed.mp4". */
export function outputName(name: string, extension: string): string {
  return `${baseName(name)}-compressed.${extension}`;
}

export function progressLabel(plan: Plan): string {
  return plan.source === 'element' ? s.reencodingSlow : s.reencoding;
}

/** A whole percentage of `part` in `whole`; 0 when there is no whole. */
export function percentOf(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

/** Whether the result should be offered with the original beside it, as the better choice. */
export function largerThanOriginal(resultBytes: number, originalBytes: number): boolean {
  return resultBytes >= originalBytes;
}

function round1(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/** What the compressed video will be, before anything is encoded. */
export function describeCompression(
  result: Compression,
  facts: SourceFacts,
  options: Options,
): Readout {
  const { plan } = result;
  const stats: ReadoutSection = {
    kind: 'stats',
    stats: [
      {
        label: s.estimate,
        value: formatBytes(plan.estimatedBytes),
        hint: s.ofOriginal(percentOf(plan.estimatedBytes, facts.size)),
      },
      { label: s.original, value: formatBytes(facts.size) },
    ],
  };
  if (plan.video.mode === 'encode') {
    stats.stats.push(
      {
        label: s.picture,
        value: s.pictureValue(plan.video.width, plan.video.height),
        hint: plan.video.frameRate ? s.rateHint(round1(plan.video.frameRate)) : s.sourceRate,
      },
      { label: s.bitrate, value: s.bitrateValue(Math.round(plan.video.bitrate / 1000)) },
    );
  }
  const notes: ReadoutSection[] = [];
  const note = (text: string, tone: 'info' | 'warn' | 'neutral' = 'neutral') =>
    notes.push({ kind: 'note', tone, text });
  const quality = {
    smaller: s.qualitySmaller,
    balanced: s.qualityBalanced,
    better: s.qualityBetter,
    size: s.qualityTarget,
  }[options.mode];
  note(quality);
  note(s.reencoded);
  if (result.poor) note(s.poor, 'warn');
  if (result.targetBytes !== null && result.targetBytes >= facts.size) {
    note(s.targetNotSmaller, 'warn');
  } else if (plan.estimatedBytes >= facts.size) note(s.estimateNotSmaller, 'warn');
  if (plan.audio.mode === 'copy') note(s.soundCopied);
  else if (plan.audio.mode === 'encode') note(s.soundReencoded);
  else if (plan.audio.why === 'cannot-encode') note(s.soundDropped, 'warn');
  else if (plan.audio.why === 'none') note(s.noSound);
  if (plan.notes.includes('not-mp4') || plan.notes.includes('fragmented')) note(s.notMp4);
  if (plan.notes.includes('webm-output')) note(s.webm);
  return { sections: [stats, ...notes] };
}
