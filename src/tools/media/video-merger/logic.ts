import { formatTimecode } from '@/engines/audio-buffer';
import {
  clipLength,
  clipShownSize,
  concatCanvas,
  ConcatRefusal,
  copyObstacles,
  evenSize,
  type AudioFamily,
  type ConcatAudioObstacle,
  type ConcatClip,
  type ConcatObstacle,
  type ConcatPlan,
  type ConcatRequest,
  type VideoFamily,
} from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import type { Readout, ReadoutSection, ReadoutStat } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** What the engine is asked for, from the options. */
export function requestFor(options: Options): ConcatRequest {
  return {
    size: options.size,
    framing: options.framing,
    audio: options.audio,
    container: options.format,
  };
}

/** A length to the millisecond, without trailing zeros: 2 -> "0:02", 1.5 -> "0:01.5". */
export function timeText(seconds: number): string {
  return formatTimecode(Math.max(0, seconds));
}

/** A list with the item at `index` moved one place up (-1) or down (1); the same list if it cannot. */
export function moveItem<T>(items: readonly T[], index: number, delta: -1 | 1): readonly T[] {
  const to = index + delta;
  if (index < 0 || index >= items.length || to < 0 || to >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(index, 1);
  next.splice(to, 0, item as T);
  return next;
}

/** How long the clips last together, in seconds. */
export function totalLength(clips: readonly ConcatClip[]): number {
  return clips.reduce((sum, clip) => sum + clipLength(clip), 0);
}

const VIDEO_CODECS: Record<VideoFamily, string> = {
  avc: s.codecAvc,
  hevc: s.codecHevc,
  av1: s.codecAv1,
  vp9: s.codecVp9,
  vp8: s.codecVp8,
  other: s.codecOther,
};

const AUDIO_CODECS: Record<AudioFamily, string> = {
  aac: s.soundAac,
  opus: s.soundOpus,
  mp3: s.soundMp3,
  other: s.soundOther,
};

export function videoCodecName(family: VideoFamily): string {
  return VIDEO_CODECS[family];
}

/** What a row of the list says about its clip. */
export type ClipLine = {
  length: string;
  resolution: string;
  codec: string;
  /** The sound's codec and channels, or null for a clip without sound. */
  sound: string | null;
  /** The file is stored turned and shown upright by a rotation setting. */
  rotated: boolean;
};

export function describeClip(clip: ConcatClip): ClipLine {
  const shown = clipShownSize(clip);
  const video = clip.facts.video;
  const audio = clip.facts.audio;
  return {
    length: timeText(clipLength(clip)),
    resolution: s.resolution(shown.width, shown.height),
    codec: videoCodecName(video?.family ?? 'other'),
    sound: audio ? s.hasSound(AUDIO_CODECS[audio.family], audio.channels) : null,
    rotated: (video?.rotation ?? 0) !== 0,
  };
}

/** One reason the picture cannot be copied, as part of a sentence. */
export function obstacleText(obstacle: ConcatObstacle): string {
  const clip = (obstacle.clip ?? 0) + 1;
  switch (obstacle.code) {
    case 'not-mp4':
      return s.whyNotMp4(clip);
    case 'fragmented':
      return s.whyFragmented(clip);
    case 'codec':
      return s.whyCodec(clip);
    case 'unclean-start':
      return s.whyUnclean(clip);
    case 'codecs-differ':
      return s.whyCodecs;
    case 'sizes-differ':
      return s.whySizes;
    case 'rotations-differ':
      return s.whyRotations;
    case 'settings-differ':
      return s.whySettings;
    case 'size-asked':
      return s.whySizeAsked;
    case 'webm-asked':
      return s.whyWebmAsked;
  }
}

const AUDIO_REASONS: Record<ConcatAudioObstacle, string> = {
  'audio-missing': s.whySoundMissing,
  'audio-codec': s.whySoundCodec,
  'audio-differs': s.whySoundDiffers,
  'audio-short': s.whySoundShort,
};

/** Most reasons one sentence names: more than this and it stops being read. */
const MAX_REASONS = 3;

/** The sentence that says why these clips are re-encoded. */
export function whyEncode(obstacles: readonly ConcatObstacle[]): string {
  return s.whyEncode(obstacles.slice(0, MAX_REASONS).map(obstacleText));
}

/** How a plan treats the clips: all copied, the picture copied and the sound re-encoded, or re-encoded. */
export function modeOf(plan: ConcatPlan): 'copy' | 'hybrid' | 'encode' {
  if (plan.video.mode === 'encode') return 'encode';
  return plan.audio.mode === 'encode' ? 'hybrid' : 'copy';
}

function outputFormat(plan: ConcatPlan): string {
  return s.formatLabel(plan.container, videoCodecName(plan.video.codec));
}

/**
 * What the join will be, in figures and plain sentences, before anything is written. Without a
 * plan (it is still being made, or this browser cannot carry it out) the figures come from the
 * clips alone, and the mode from whether anything stands in the way of copying them.
 */
export function describeJoin(
  clips: readonly ConcatClip[],
  request: ConcatRequest,
  plan: ConcatPlan | null,
): Readout {
  const obstacles = plan ? plan.obstacles : copyObstacles(clips, request);
  const mode = plan ? modeOf(plan) : obstacles.length === 0 ? 'copy' : 'encode';
  const canvas = concatCanvas(clips, request.size);
  const size = plan
    ? { width: plan.width, height: plan.height }
    : mode === 'copy'
      ? canvas
      : { width: evenSize(canvas.width), height: evenSize(canvas.height) };
  // The picture leads: on a phone the first figure has a row to itself, and this is the longest.
  const stats: ReadoutStat[] = [
    {
      label: s.outputResolution,
      value: s.resolution(size.width, size.height),
      ...(plan ? { hint: outputFormat(plan) } : {}),
    },
    { label: s.totalClips, value: clips.length.toLocaleString('en-US') },
    { label: s.totalDuration, value: timeText(plan?.outputDuration ?? totalLength(clips)) },
    {
      label: s.mode,
      value: mode === 'copy' ? s.modeCopy : mode === 'hybrid' ? s.modeHybrid : s.modeEncode,
      hint:
        mode === 'copy'
          ? s.modeCopyHint
          : mode === 'hybrid'
            ? s.modeHybridHint
            : plan
              ? s.modeEncodeHint(outputFormat(plan))
              : undefined,
    },
  ];
  if (plan) {
    stats.push({
      label: s.estimate,
      value: formatBytes(plan.estimatedBytes),
      hint: s.estimateHint,
    });
  }
  const notes: ReadoutSection[] = [];
  const note = (text: string, tone: 'info' | 'warn' | 'neutral' = 'neutral') =>
    notes.push({ kind: 'note', tone, text });
  if (mode === 'encode') {
    note(whyEncode(obstacles), 'info');
    note(s.encodeMeans(size.width, size.height));
  } else note(mode === 'hybrid' ? s.whyCopyPicture : s.whyCopy, 'info');
  if (plan) {
    const has = (code: ConcatPlan['notes'][number]) => plan.notes.includes(code);
    if (has('letterboxed')) note(s.letterboxed);
    if (has('cropped')) note(s.cropped);
    if (plan.audio.mode === 'encode' && mode === 'hybrid') {
      note(s.soundOnlyEncoded(plan.audioObstacles.map((o) => AUDIO_REASONS[o])));
    } else if (plan.audio.mode === 'encode') {
      note(s.soundEncoded);
      if (has('audio-silence')) note(s.soundSilence);
    } else if (has('audio-gaps')) note(s.soundGaps, 'warn');
    else if (plan.audio.mode === 'copy') note(s.soundCopied);
    else if (has('audio-not-encodable')) note(s.soundLost, 'warn');
    else if (plan.audio.mode === 'drop') {
      note(plan.audio.why === 'asked' ? s.soundRemoved : s.soundNone);
    }
    if (has('audio-opus-in-mp4')) note(s.opusInMp4);
    if (has('webm-output')) note(s.webmInstead, 'info');
    if (has('mp4-output')) note(s.mp4Instead, 'info');
    if (has('slow-source')) note(s.slow);
  }
  return { sections: [{ kind: 'stats', stats }, ...notes] };
}

/**
 * An error as this tool says it. The planner refuses in the engine's words, which speak of one
 * file; what it refused is said here for a set of clips, naming the clip. Anything else is passed
 * on as it is.
 */
export function wordRefusal(error: unknown): unknown {
  if (!(error instanceof ConcatRefusal)) return error;
  const { problem } = error;
  const say = (message: string, detail?: string) =>
    new ToolError(message, { ...(detail ? { detail } : {}), cause: error });
  switch (problem.code) {
    case 'no-clips':
      return say(s.needMore);
    case 'no-picture':
      return say(s.noPictureClip(problem.clip + 1));
    case 'unreadable':
      return say(s.unreadableClip(problem.clip + 1));
    case 'cannot-reencode':
      return say(
        s.cannotReencode,
        problem.encoderFailed ? s.encoderFailedDetail : s.cannotReencodeDetail,
      );
    case 'cannot-encode-size':
      return say(s.cannotEncodeSize(problem.width, problem.height), s.smallerSizeDetail);
    case 'cannot-decode':
      return say(s.cannotDecodeClip(problem.clip + 1), s.cannotDecodeDetail);
    case 'too-large':
      return say(s.tooLarge(problem.megabytes), s.tooLargeDetail);
  }
}

/** "merged-video.mp4" or "merged-video.webm". */
export function outputName(extension: 'mp4' | 'webm'): string {
  return `${s.outputBase}.${extension}`;
}

/** What the progress bar says while clip `index` (from zero) is worked on. */
export function progressLabel(index: number, total: number, fraction: number): string {
  if (fraction >= 1) return s.finishing;
  return s.joiningClip(Math.min(total, index + 1), total);
}
