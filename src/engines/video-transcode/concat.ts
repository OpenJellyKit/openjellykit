/**
 * Joining clips end to end: what each clip must share for its samples to be copied into one file
 * untouched, the plan when they must be re-encoded onto one canvas instead, and the timing of the
 * samples written. Pure, like the rest of the planner: tested in Node across capability sets. The
 * runner is `concat-run.ts`.
 */
import { ToolError } from '@/lib/errors';
import { audioBitrate, chooseBitrate, copyableVideo } from './codecs';
import type { Demuxed } from './demux';
import {
  centredCrop,
  evenSize,
  fitSize,
  frameTransform,
  rotateMatrix,
  rotationMatrix,
  shownSize,
} from './geometry';
import {
  ELEMENT_FALLBACK_RATE,
  ELEMENT_MAX_RATE,
  KEYFRAME_INTERVAL,
  OVERHEAD_PER_SECOND,
} from './plan';
import { s } from './strings';
import {
  AUDIO_PREROLL,
  decodeTime,
  presentationTime,
  sampleDuration,
  TIME_EPSILON,
  type EditTiming,
} from './timeline';
import type {
  AudioEncodeCodec,
  Capabilities,
  FrameTransform,
  OutputContainer,
  SampleTable,
  SourceFacts,
  VideoEncodeCodec,
  VideoFamily,
} from './types';

/** The joined file is assembled in memory: a plan above this is refused before anything is read. */
export const MAX_CONCAT_OUTPUT_BYTES = 1024 * 1024 * 1024;
/**
 * Seconds of sound the copied clips may lack, all together, before the sound is re-encoded
 * instead (silence fills the gaps): below this no one can tell the sound from its picture.
 */
export const CONCAT_AUDIO_SLACK = 0.04;
/** How much of a clip's first sample is read to see what kind of keyframe it starts on. */
export const FIRST_SAMPLE_PROBE_BYTES = 64 * 1024;

/**
 * What a clip's index says about joining it to others, as plain data (it crosses from the
 * worker): present for an MP4 or MOV whose tables were read.
 */
export type SpliceFacts = {
  video: {
    /** The decoder configuration (avcC, hvcC, av1C) as hex: equal text, one decoder plays both. */
    config: string;
    /** When the first frame is shown, in seconds on the file's own clock. */
    start: number;
    /** Seconds the clip lasts once joined: from its first frame shown to the end of its last. */
    length: number;
    /** The longest any frame is decoded before it is shown (B-frames), in seconds. */
    reorder: number;
    /**
     * Every sample is shown, and the clip starts on a keyframe that needs nothing before it: its
     * samples can follow another clip's as they are.
     */
    clean: boolean;
    frames: number;
  };
  audio: {
    /** Codec, rate, channels and description as text: equal text, one decoder plays both. */
    config: string;
    /** Where the sound starts and ends, in seconds from the first frame shown. */
    start: number;
    end: number;
    /** Seconds one packet lasts. */
    packet: number;
  } | null;
};

export type ConcatClip = { facts: SourceFacts; splice: SpliceFacts | null };

export type ConcatRequest = {
  /** The output picture: the first clip's, the largest clip's, or a standard size. */
  size: 'first' | 'largest' | '1080p' | '720p';
  /** A clip of another shape is shown whole with bars, or fills the frame and loses its edges. */
  framing: 'fit' | 'fill';
  audio: 'keep' | 'drop';
  container: 'auto' | OutputContainer;
};

export const DEFAULT_CONCAT_REQUEST: ConcatRequest = {
  size: 'first',
  framing: 'fit',
  audio: 'keep',
  container: 'auto',
};

/** What this browser can do for a set of clips and an output, found by asking it. */
export type ConcatCapabilities = Pick<
  Capabilities,
  'webCodecs' | 'encodeVideo' | 'encoderFailedTest' | 'encodeAudio'
> & {
  /** One per clip, in order. */
  clips: Pick<Capabilities, 'decodeVideo' | 'decodeAudio' | 'playsInElement'>[];
};

/** A browser that can do nothing but copy. */
export const NO_CONCAT_CAPABILITIES: ConcatCapabilities = {
  webCodecs: false,
  encodeVideo: {},
  encodeAudio: {},
  clips: [],
};

/** Why the picture of these clips cannot be copied; `clip` counts from zero where one is named. */
export type ConcatObstacle = {
  code:
    | 'not-mp4'
    | 'fragmented'
    | 'codec'
    | 'codecs-differ'
    | 'sizes-differ'
    | 'rotations-differ'
    | 'settings-differ'
    | 'unclean-start'
    | 'size-asked'
    | 'webm-asked';
  clip?: number;
};

/** Why the sound of these clips cannot be copied as it is. */
export type ConcatAudioObstacle = 'audio-missing' | 'audio-codec' | 'audio-differs' | 'audio-short';

export type ConcatNote =
  | 'audio-copied'
  | 'audio-reencoded'
  | 'audio-not-encodable'
  /** The sound is copied although some clips lack a little of it: silence could not be encoded. */
  | 'audio-gaps'
  /** Clips without sound are given silence. */
  | 'audio-silence'
  | 'audio-opus-in-mp4'
  /** The container asked for cannot be written here, so the other one is. */
  | 'webm-output'
  | 'mp4-output'
  | 'slow-source'
  | 'letterboxed'
  | 'cropped'
  | 'scaled';

export type ConcatVideoPlan =
  | {
      mode: 'copy';
      codec: 'avc' | 'hevc' | 'av1';
      /** Coded size and the matrix that turns it, as every clip has them. */
      width: number;
      height: number;
      matrix: number[];
      /** How far every frame is shown after its decode time allows: the largest reordering. */
      delay: number;
    }
  | {
      mode: 'encode';
      codec: VideoEncodeCodec;
      codecString: string;
      width: number;
      height: number;
      bitrate: number;
      nominalRate: number;
      keyframeInterval: number;
      hardware: boolean;
    };

export type ConcatAudioPlan =
  | { mode: 'copy'; codec: AudioEncodeCodec; sampleRate: number; channels: number }
  | {
      mode: 'encode';
      codec: AudioEncodeCodec;
      codecString: string;
      sampleRate: number;
      channels: number;
      bitrate: number;
    }
  | { mode: 'drop'; why: 'asked' | 'none' | 'cannot-encode' };

/** One clip's place in the output and where its picture and sound come from. */
export type ConcatClipPlan = {
  /** Seconds into the output where the clip starts, and how long it lasts. */
  at: number;
  length: number;
  /** When its first frame is shown on the file's own clock. */
  zero: number;
  /** A re-encoded picture: the file's samples, or frames from a playing <video> at `rate`. */
  source: 'samples' | 'element';
  rate: number;
  /** The picture as it is decoded: the coded size, or for a <video> the size as shown. */
  decoded: { width: number; height: number };
  /** The drawing onto the output canvas; null when frames go to the encoder as they are. */
  transform: FrameTransform | null;
  /** Re-encoded sound: decoded from the file's packets, decoded on the page, or silence. */
  audio: 'samples' | 'pcm' | 'silence';
};

export type ConcatPlan = {
  container: OutputContainer;
  mime: string;
  extension: OutputContainer;
  /** The picture as shown: after any rotation setting. */
  width: number;
  height: number;
  video: ConcatVideoPlan;
  audio: ConcatAudioPlan;
  clips: ConcatClipPlan[];
  /** Nothing is decoded or encoded: every frame and packet is the source's own. */
  lossless: boolean;
  outputDuration: number;
  estimatedBytes: number;
  /** Why the picture is re-encoded; empty when it is copied. */
  obstacles: ConcatObstacle[];
  /** Why the sound is not copied as it is; empty when it is, or when there is none to keep. */
  audioObstacles: ConcatAudioObstacle[];
  notes: ConcatNote[];
};

function hex(bytes: Uint8Array | null): string {
  if (!bytes) return '';
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

/**
 * Whether a clip's first sample is a keyframe that resets the decoder (H.264 IDR; HEVC IDR, BLA
 * or CRA), from the NAL units at its start. A sample that cannot be read this way, and codecs
 * that mark such frames only in the index (AV1), are trusted to be what the index says.
 */
export function startsOnResetFrame(
  family: VideoFamily,
  description: Uint8Array | null,
  sample: Uint8Array | null,
): boolean {
  if (!sample || !description || (family !== 'avc' && family !== 'hevc')) return true;
  const lengthSize = ((description[family === 'avc' ? 4 : 21] ?? 3) & 3) + 1;
  let at = 0;
  while (at + lengthSize < sample.length) {
    let size = 0;
    for (let i = 0; i < lengthSize; i += 1) size = size * 256 + (sample[at + i] ?? 0);
    const header = sample[at + lengthSize] ?? 0;
    if (size <= 0) return true;
    if (family === 'avc') {
      const type = header & 0x1f;
      if (type === 5) return true;
      if (type >= 1 && type <= 4) return false;
    } else {
      const type = (header >> 1) & 0x3f;
      if (type >= 16 && type <= 21) return true;
      if (type <= 31) return false;
    }
    at += lengthSize + size;
  }
  return true;
}

/**
 * What a demuxed clip's tables say about joining it. `firstSample` is the start of the first
 * video sample (`FIRST_SAMPLE_PROBE_BYTES` of it are enough), or null to trust the index. Null
 * for a file whose tables were not read.
 */
export function spliceFacts(demuxed: Demuxed, firstSample: Uint8Array | null): SpliceFacts | null {
  const track = demuxed.video;
  const video = demuxed.facts.video;
  if (!track || !video || track.table.count === 0) return null;
  const table = track.table;
  const decodeStart = decodeTime(table, 0);
  const decodeLast = decodeTime(table, table.count - 1);
  // What one frame lasts, on average: the length of the last frame shown where the index cannot
  // say (with B-frames a sample's stored length belongs to its place in decode order).
  const frame =
    table.count > 1 ? (decodeLast - decodeStart) / (table.count - 1) : sampleDuration(table, 0);
  let first = Infinity;
  let latest = -Infinity;
  let ownEnd = -Infinity;
  let reordered = false;
  for (let i = 0; i < table.count; i += 1) {
    const shown = presentationTime(table, i);
    if (shown < latest) reordered = true;
    first = Math.min(first, shown);
    latest = Math.max(latest, shown);
    ownEnd = Math.max(ownEnd, shown + sampleDuration(table, i));
  }
  const last = reordered ? latest + frame : ownEnd;
  // An edit list may hide frames at either end (a clip trimmed on a phone): those must not come
  // back when the clip is joined, and only re-encoding can leave them out in the middle of a file.
  const hiddenStart = first < table.delay - TIME_EPSILON;
  const start = hiddenStart ? table.delay : first;
  const shown = table.shown ?? null;
  const hiddenEnd = shown !== null && last - (start + shown) > Math.max(frame / 2, 0.002);
  const end = hiddenEnd && shown !== null ? start + shown : last;
  let reorder = 0;
  for (let i = 0; i < table.count; i += 1) {
    reorder = Math.max(
      reorder,
      decodeTime(table, i) - decodeStart - (presentationTime(table, i) - first),
    );
  }
  const trimmed = hiddenStart || hiddenEnd;
  const clean =
    !trimmed &&
    table.sync[0] === 1 &&
    presentationTime(table, 0) <= first + TIME_EPSILON &&
    startsOnResetFrame(video.family, track.description, firstSample);
  const audio = demuxed.audio;
  const sound = demuxed.facts.audio;
  let audioFacts: SpliceFacts['audio'] = null;
  if (audio && sound && audio.table.count > 0) {
    const packets = audio.table;
    let audioEnd = -Infinity;
    for (let i = 0; i < packets.count; i += 1) {
      audioEnd = Math.max(audioEnd, presentationTime(packets, i) + sampleDuration(packets, i));
    }
    audioFacts = {
      config: `${audio.codec}/${sound.sampleRate}/${sound.channels}/${hex(audio.description)}`,
      start: Math.max(presentationTime(packets, 0), packets.delay) - start,
      end: audioEnd - start,
      packet: sampleDuration(packets, 0),
    };
  }
  return {
    video: {
      config: hex(track.description),
      start,
      // Never shorter than its decode times need to stay ahead of the clip that follows.
      length: trimmed ? end - start : Math.max(last - first, decodeLast - decodeStart + frame),
      reorder: Math.max(0, reorder),
      clean,
      frames: table.count,
    },
    audio: audioFacts,
  };
}

/** A clip's picture as it is shown: turned as the file says. */
export function clipShownSize(clip: ConcatClip): { width: number; height: number } {
  const video = clip.facts.video;
  if (!video) return { width: 0, height: 0 };
  return shownSize(video.width, video.height, video.rotation);
}

/** How long a clip lasts once joined, in seconds. */
export function clipLength(clip: ConcatClip): number {
  return clip.splice ? clip.splice.video.length : (clip.facts.duration ?? 0);
}

const STANDARD: Record<'1080p' | '720p', { long: number; short: number }> = {
  '1080p': { long: 1920, short: 1080 },
  '720p': { long: 1280, short: 720 },
};

/**
 * The output picture for a set of clips: the first clip's, the largest clip's (most pixels), or
 * a standard size turned the way the first clip is (upright for a portrait clip).
 */
export function concatCanvas(
  clips: readonly ConcatClip[],
  size: ConcatRequest['size'],
): { width: number; height: number } {
  const first = clips[0] ? clipShownSize(clips[0]) : { width: 0, height: 0 };
  if (size === 'first') return first;
  if (size === 'largest') {
    let best = first;
    for (const clip of clips) {
      const shown = clipShownSize(clip);
      if (shown.width * shown.height > best.width * best.height) best = shown;
    }
    return best;
  }
  const { long, short } = STANDARD[size];
  return first.height > first.width
    ? { width: short, height: long }
    : { width: long, height: short };
}

/**
 * Why the picture of these clips cannot be copied into one file as it is: an empty list means it
 * can. Copying needs every clip to be an MP4 or MOV in one copyable codec with the same coded
 * size, rotation and decoder configuration, each starting on a keyframe that needs nothing before
 * it, and an output that asks for nothing else.
 */
export function copyObstacles(
  clips: readonly ConcatClip[],
  request: ConcatRequest,
): ConcatObstacle[] {
  const out: ConcatObstacle[] = [];
  const add = (code: ConcatObstacle['code'], clip?: number) => {
    if (clip === undefined && out.some((o) => o.code === code)) return;
    out.push(clip === undefined ? { code } : { code, clip });
  };
  const head = clips[0]?.facts.video;
  clips.forEach((clip, index) => {
    const video = clip.facts.video;
    if (!clip.facts.demuxed || !clip.splice || !video) {
      add(clip.facts.notDemuxed === 'fragmented' ? 'fragmented' : 'not-mp4', index);
      return;
    }
    if (!copyableVideo(video.family)) add('codec', index);
    else if (!clip.splice.video.clean) add('unclean-start', index);
    if (!head || index === 0) return;
    if (video.family !== head.family) add('codecs-differ');
    else if (video.width !== head.width || video.height !== head.height) add('sizes-differ');
    else if (video.rotation !== head.rotation || video.mirrored !== head.mirrored) {
      add('rotations-differ');
    } else if (clip.splice.video.config !== clips[0]?.splice?.video.config) add('settings-differ');
  });
  const canvas = concatCanvas(clips, request.size);
  const first = clips[0] ? clipShownSize(clips[0]) : canvas;
  if (out.length === 0 && (canvas.width !== first.width || canvas.height !== first.height)) {
    add('size-asked');
  }
  if (request.container === 'webm') add('webm-asked');
  return out;
}

/**
 * Seconds of sound the clips lack against their pictures, all together: sound that starts after
 * a clip's first frame, or stops before the next clip begins. Copied packets cannot fill it.
 */
export function audioShortfall(clips: readonly ConcatClip[]): number {
  let total = 0;
  clips.forEach((clip, index) => {
    const audio = clip.splice?.audio;
    if (!audio || !clip.splice) return;
    const half = audio.packet / 2;
    total += Math.max(0, audio.start - half);
    if (index < clips.length - 1) {
      total += Math.max(0, clip.splice.video.length - audio.end - half);
    }
  });
  return total;
}

/** Why the sound of these clips cannot be copied as it is: an empty list means it can. */
export function audioCopyObstacles(clips: readonly ConcatClip[]): ConcatAudioObstacle[] {
  const out = new Set<ConcatAudioObstacle>();
  const head = clips[0]?.splice?.audio ?? null;
  for (const clip of clips) {
    if (!clip.facts.audio) {
      out.add('audio-missing');
      continue;
    }
    const family = clip.facts.audio.family;
    if (!clip.splice?.audio || (family !== 'aac' && family !== 'opus')) out.add('audio-codec');
    else if (head && clip.splice.audio.config !== head.config) out.add('audio-differs');
  }
  if (out.size === 0 && audioShortfall(clips) > CONCAT_AUDIO_SLACK) out.add('audio-short');
  return [...out];
}

/** The sample rate and channel count re-encoded sound is brought to, or null with no sound. */
export function concatAudioTarget(
  clips: readonly ConcatClip[],
): { sampleRate: number; channels: number } | null {
  const tracks = clips.flatMap((clip) => (clip.facts.audio ? [clip.facts.audio] : []));
  if (tracks.length === 0) return null;
  return {
    sampleRate: tracks.every((track) => track.sampleRate === 44100) ? 44100 : 48000,
    channels: tracks.some((track) => track.channels > 1) ? 2 : 1,
  };
}

/** The highest frame rate among the clips: the rate an encoder is asked about. */
export function concatFrameRate(clips: readonly ConcatClip[]): number {
  let rate = 0;
  for (const clip of clips) rate = Math.max(rate, clip.facts.video?.frameRate ?? 0);
  if (!(rate > 0)) rate = ELEMENT_FALLBACK_RATE;
  return Math.max(1, Math.min(240, Math.round(rate * 1000) / 1000));
}

/**
 * The drawing that puts one clip's frames on the output canvas: turned as the file says, then
 * shown whole and centred with black bars (`fit`) or scaled to fill it, its edges cut evenly
 * (`fill`). Null when the frames already are the canvas. `source` is the picture as decoded: for
 * a playing <video>, already turned.
 */
export function clipTransform(
  source: { width: number; height: number; rotation: 0 | 90 | 180 | 270 },
  canvas: { width: number; height: number },
  framing: ConcatRequest['framing'],
): { transform: FrameTransform | null; fitted: 'same' | 'scaled' | 'letterboxed' | 'cropped' } {
  const shown = shownSize(source.width, source.height, source.rotation);
  const same = shown.width === canvas.width && shown.height === canvas.height;
  if (same && source.rotation === 0) return { transform: null, fitted: 'same' };
  const sameShape = Math.abs(shown.width * canvas.height - shown.height * canvas.width) <= 1;
  const base = {
    width: source.width,
    height: source.height,
    sourceRotation: source.rotation,
    rotate: 0 as const,
    flip: 'none' as const,
  };
  if (sameShape || framing === 'fill') {
    const crop = sameShape
      ? null
      : centredCrop(shown.width, shown.height, canvas.width, canvas.height);
    return {
      transform: frameTransform({ ...base, crop, size: canvas }),
      fitted: same ? 'same' : sameShape ? 'scaled' : 'cropped',
    };
  }
  const inside = fitSize(shown, canvas, { upscale: true });
  const drawn = frameTransform({ ...base, crop: null, size: inside });
  const [a, b, c, d, e, f] = drawn.matrix;
  const left = Math.floor((canvas.width - drawn.width) / 2);
  const top = Math.floor((canvas.height - drawn.height) / 2);
  return {
    transform: {
      ...drawn,
      matrix: [a, b, c, d, e + left, f + top],
      width: canvas.width,
      height: canvas.height,
    },
    fitted: 'letterboxed',
  };
}

/**
 * Why a set of clips cannot be joined as asked, for a tool to word: the engine's own sentence
 * (the error's message) speaks of one file, and a tool that joins several can name the clip.
 * `clip` counts from zero.
 */
export type ConcatProblem =
  | { code: 'no-clips' }
  | { code: 'no-picture'; clip: number }
  | { code: 'unreadable'; clip: number }
  /** The clips need re-encoding and this browser cannot: no WebCodecs, or encoders that fail. */
  | { code: 'cannot-reencode'; encoderFailed: boolean }
  | { code: 'cannot-encode-size'; width: number; height: number }
  | { code: 'cannot-decode'; clip: number }
  | { code: 'too-large'; megabytes: number };

/** A `ToolError` from the join planner that also says, as data, what stood in the way. */
export class ConcatRefusal extends ToolError {
  constructor(
    readonly problem: ConcatProblem,
    message: string,
    detail?: string,
  ) {
    super(message, detail === undefined ? {} : { detail });
    this.name = 'ToolError';
  }
}

function checkSize(bytes: number): void {
  if (bytes > MAX_CONCAT_OUTPUT_BYTES) {
    throw new ConcatRefusal(
      { code: 'too-large', megabytes: MAX_CONCAT_OUTPUT_BYTES / 1024 / 1024 },
      s.outputTooLarge,
    );
  }
}

/**
 * Decides how a set of clips is joined, in order. The picture is copied when nothing stands in
 * the way (`copyObstacles`), in every browser; otherwise each clip is decoded, drawn onto one
 * canvas and encoded as one stream. The sound is copied when every clip's fits the others',
 * re-encoded (silence where a clip has none) when it does not, and left out when this browser can
 * do neither. Throws a `ConcatRefusal` (a `ToolError` that names the problem as data) when the
 * clips need a re-encode this browser cannot do.
 */
export function planConcat(
  clips: readonly ConcatClip[],
  request: ConcatRequest,
  caps: ConcatCapabilities,
): ConcatPlan {
  if (clips.length === 0) throw new ConcatRefusal({ code: 'no-clips' }, s.noVideo);
  const lengths = clips.map((clip) => clipLength(clip));
  clips.forEach((clip, index) => {
    if (!clip.facts.video) throw new ConcatRefusal({ code: 'no-picture', clip: index }, s.noVideo);
    if (!((lengths[index] ?? 0) > 0)) {
      throw new ConcatRefusal({ code: 'unreadable', clip: index }, s.damaged);
    }
  });
  const starts: number[] = [];
  let total = 0;
  for (const length of lengths) {
    starts.push(total);
    total += length;
  }
  const notes: ConcatNote[] = [];
  const obstacles = copyObstacles(clips, request);
  const someSound = clips.some((clip) => clip.facts.audio !== null);
  const wantAudio = request.audio === 'keep' && someSound;
  const audioObstacles = wantAudio ? audioCopyObstacles(clips) : [];
  const hard = audioObstacles.filter((o) => o !== 'audio-short');
  const head = clips[0];
  const headSound = head?.facts.audio ?? null;
  const copiedSound = (): ConcatAudioPlan => ({
    mode: 'copy',
    codec: headSound?.family === 'opus' ? 'opus' : 'aac',
    sampleRate: headSound?.sampleRate ?? 48000,
    channels: headSound?.channels ?? 2,
  });
  const encodedSound = (container: OutputContainer): ConcatAudioPlan | null => {
    const codec: AudioEncodeCodec | null =
      container === 'webm'
        ? caps.encodeAudio.opus
          ? 'opus'
          : null
        : caps.encodeAudio.aac
          ? 'aac'
          : caps.encodeAudio.opus
            ? 'opus'
            : null;
    const encoder = codec ? caps.encodeAudio[codec] : undefined;
    if (!codec || !encoder) return null;
    if (container === 'mp4' && codec === 'opus') notes.push('audio-opus-in-mp4');
    return {
      mode: 'encode',
      codec,
      codecString: encoder.codec,
      sampleRate: encoder.sampleRate,
      // Sound is mixed to mono or stereo before it is encoded.
      channels: Math.min(2, encoder.channels),
      bitrate: audioBitrate(Math.min(2, encoder.channels)),
    };
  };
  /** The sound for a container: copied if it can be (`mayCopy`), else encoded, else left out. */
  const planSound = (container: OutputContainer, mayCopy: boolean): ConcatAudioPlan => {
    if (!wantAudio) return { mode: 'drop', why: someSound ? 'asked' : 'none' };
    if (mayCopy && audioObstacles.length === 0) {
      notes.push('audio-copied');
      return copiedSound();
    }
    const encoded = encodedSound(container);
    if (encoded) {
      notes.push('audio-reencoded');
      if (clips.some((clip) => !clip.facts.audio)) notes.push('audio-silence');
      return encoded;
    }
    if (mayCopy && hard.length === 0) {
      notes.push('audio-copied', 'audio-gaps');
      return copiedSound();
    }
    notes.push('audio-not-encodable');
    return { mode: 'drop', why: 'cannot-encode' };
  };
  const audioSource = (index: number): ConcatClipPlan['audio'] => {
    const clip = clips[index];
    if (!clip?.facts.audio) return 'silence';
    return clip.facts.demuxed && caps.clips[index]?.decodeAudio ? 'samples' : 'pcm';
  };
  const zeroOf = (index: number) => clips[index]?.splice?.video.start ?? 0;

  if (obstacles.length === 0 && head?.facts.video) {
    const video = head.facts.video;
    const audio = planSound('mp4', true);
    let bytes = 0;
    for (const clip of clips) bytes += clip.facts.size;
    if (audio.mode === 'drop' && someSound) bytes *= 0.9;
    if (audio.mode === 'encode') bytes += (audio.bitrate * total) / 8;
    checkSize(bytes);
    const shown = clipShownSize(head);
    return {
      container: 'mp4',
      mime: 'video/mp4',
      extension: 'mp4',
      width: shown.width,
      height: shown.height,
      video: {
        mode: 'copy',
        codec: video.family as 'avc' | 'hevc' | 'av1',
        width: video.width,
        height: video.height,
        matrix: rotateMatrix(video.matrix ?? rotationMatrix(video.rotation), 0),
        delay: Math.max(0, ...clips.map((clip) => clip.splice?.video.reorder ?? 0)),
      },
      audio,
      clips: clips.map((_, index) => ({
        at: starts[index] ?? 0,
        length: lengths[index] ?? 0,
        zero: zeroOf(index),
        source: 'samples',
        rate: 0,
        decoded: { width: video.width, height: video.height },
        transform: null,
        audio: audioSource(index),
      })),
      lossless: audio.mode !== 'encode',
      outputDuration: total,
      estimatedBytes: Math.round(bytes),
      obstacles,
      audioObstacles,
      notes,
    };
  }

  // Re-encoding from here on.
  const canvasAsked = concatCanvas(clips, request.size);
  const canvas = { width: evenSize(canvasAsked.width), height: evenSize(canvasAsked.height) };
  const hasAvc = Boolean(caps.encodeVideo.avc);
  const vp: VideoEncodeCodec | null = caps.encodeVideo.vp9
    ? 'vp9'
    : caps.encodeVideo.vp8
      ? 'vp8'
      : null;
  if (!caps.webCodecs || (!hasAvc && !vp)) {
    if (caps.webCodecs && !caps.encoderFailedTest) {
      throw new ConcatRefusal(
        { code: 'cannot-encode-size', ...canvas },
        s.cannotEncodeSize(canvas.width, canvas.height),
        s.cannotEncodeSizeDetail,
      );
    }
    throw new ConcatRefusal(
      { code: 'cannot-reencode', encoderFailed: caps.webCodecs },
      s.cannotReencode,
    );
  }
  const sources = clips.map((clip, index): 'samples' | 'element' => {
    const can = caps.clips[index];
    if (clip.facts.demuxed && can?.decodeVideo) return 'samples';
    if (can?.playsInElement) return 'element';
    throw new ConcatRefusal(
      { code: 'cannot-decode', clip: index },
      s.cannotDecode,
      s.cannotDecodeDetail,
    );
  });
  if (sources.includes('element')) notes.push('slow-source');

  const audioCopy = wantAudio && audioObstacles.length === 0;
  const mp4Audio = !wantAudio || audioCopy || Boolean(caps.encodeAudio.aac);
  const webmAudio = !wantAudio || Boolean(caps.encodeAudio.opus);
  let container: OutputContainer;
  if (request.container === 'mp4' && hasAvc) container = 'mp4';
  else if (request.container === 'webm' && vp) container = 'webm';
  else if (hasAvc && mp4Audio) container = 'mp4';
  else if (vp && webmAudio) container = 'webm';
  else container = hasAvc ? 'mp4' : 'webm';
  if (container === 'webm' && request.container !== 'webm') notes.push('webm-output');
  if (container === 'mp4' && request.container === 'webm') notes.push('mp4-output');
  const audio = planSound(container, container === 'mp4');

  const codec: VideoEncodeCodec = container === 'mp4' ? 'avc' : (vp ?? 'vp8');
  const encoder = caps.encodeVideo[codec];
  const nominalRate = concatFrameRate(clips);
  let bitrate = 0;
  const fits = new Set<string>();
  const plans = clips.map((clip, index): ConcatClipPlan => {
    const video = clip.facts.video;
    const source = sources[index] ?? 'samples';
    // A <video> element hands over frames already turned the way the file says to show them.
    const decoded =
      source === 'element' || !video
        ? { ...clipShownSize(clip), rotation: 0 as const }
        : { width: video.width, height: video.height, rotation: video.rotation };
    const { transform, fitted } = clipTransform(decoded, canvas, request.framing);
    fits.add(fitted);
    const rate = video?.frameRate ?? ELEMENT_FALLBACK_RATE;
    bitrate = Math.max(
      bitrate,
      chooseBitrate({
        sourceBitRate: video?.bitRate ?? null,
        sourceWidth: video?.width ?? canvas.width,
        sourceHeight: video?.height ?? canvas.height,
        sourceRate: video?.frameRate ?? null,
        width: canvas.width,
        height: canvas.height,
        frameRate: Math.min(rate, nominalRate),
      }),
    );
    return {
      at: starts[index] ?? 0,
      length: lengths[index] ?? 0,
      zero: zeroOf(index),
      source,
      rate: Math.min(ELEMENT_MAX_RATE, rate),
      decoded: { width: decoded.width, height: decoded.height },
      transform,
      audio: audioSource(index),
    };
  });
  if (fits.has('letterboxed')) notes.push('letterboxed');
  if (fits.has('cropped')) notes.push('cropped');
  if (fits.has('scaled')) notes.push('scaled');
  const audioBits =
    audio.mode === 'encode'
      ? audio.bitrate
      : audio.mode === 'copy'
        ? Math.max(...clips.map((clip) => clip.facts.audio?.bitRate ?? 128_000))
        : 0;
  const estimatedBytes = Math.round(
    ((bitrate + audioBits) * total) / 8 + OVERHEAD_PER_SECOND * total,
  );
  checkSize(estimatedBytes);
  return {
    container,
    mime: container === 'mp4' ? 'video/mp4' : 'video/webm',
    extension: container,
    width: canvas.width,
    height: canvas.height,
    video: {
      mode: 'encode',
      codec,
      codecString: encoder?.codec ?? codec,
      width: canvas.width,
      height: canvas.height,
      bitrate,
      nominalRate,
      keyframeInterval: KEYFRAME_INTERVAL,
      hardware: encoder?.hardware ?? false,
    },
    audio,
    clips: plans,
    lossless: false,
    outputDuration: total,
    estimatedBytes,
    obstacles,
    audioObstacles,
    notes,
  };
}

/** Whether a plan made without asking the browser about its codecs is the one to run. */
export function planNeedsNoCodecs(plan: ConcatPlan): boolean {
  return (
    plan.lossless &&
    !plan.notes.includes('audio-not-encodable') &&
    !plan.notes.includes('audio-gaps')
  );
}

/** Output timing of one clip's copied samples, in seconds, in decode order. */
export type ConcatTiming = { dts: Float64Array; pts: Float64Array; duration: Float64Array };

/**
 * Timing for copying every video sample of a clip that starts `at` seconds into the output.
 * Decode times carry on from the clip before; every frame is shown `delay` seconds after the
 * output's decode clock (the most any clip reorders its frames), so no frame is ever shown before
 * it is decoded and each clip's first frame lands exactly where the one before ended. The track's
 * edit starts playback at `delay`.
 */
export function concatVideoTiming(table: SampleTable, at: number, delay: number): ConcatTiming {
  const n = table.count;
  const dts = new Float64Array(n);
  const pts = new Float64Array(n);
  const duration = new Float64Array(n);
  let first = Infinity;
  for (let i = 0; i < n; i += 1) first = Math.min(first, presentationTime(table, i));
  const base = decodeTime(table, 0);
  for (let i = 0; i < n; i += 1) {
    dts[i] = at + decodeTime(table, i) - base;
    pts[i] = Math.max(dts[i] ?? 0, at + delay + presentationTime(table, i) - first);
    duration[i] = sampleDuration(table, i);
  }
  return { dts, pts, duration };
}

/** One clip's copied sound: the packets taken, and when each is written (output seconds). */
export type ConcatAudioTile = { index: Uint32Array } & ConcatTiming;

/**
 * Timing for the sound of joined clips, copied packet by packet. Packets do not divide a clip
 * exactly, so each clip gives the packets whose middle falls inside it and they are written back
 * to back: every clip's sound starts within half a packet (about 11 ms of AAC at 48 kHz) of its
 * picture and the error never adds up. Where a clip's sound starts late or runs out early, the
 * next packet waits for its picture and the one before it is held (`gaps` counts those seconds:
 * players that count samples rather than read times drift by as much, which is why the planner
 * prefers to re-encode such sound). The first clip keeps `preroll` seconds of packets before its
 * first frame, hidden by the edit, so decoders start clean.
 */
export function concatAudioTiming(
  clips: readonly { table: SampleTable; zero: number; at: number; length: number }[],
  preroll = AUDIO_PREROLL,
): { tiles: ConcatAudioTile[]; edit: EditTiming; gaps: number } {
  const picked: { index: number[]; at: number[]; length: number[] }[] = [];
  const total = clips.reduce((end, clip) => Math.max(end, clip.at + clip.length), 0);
  let cursor = 0;
  let written = false;
  let gaps = 0;
  clips.forEach((clip, k) => {
    const { table } = clip;
    const out = { index: [] as number[], at: [] as number[], length: [] as number[] };
    picked.push(out);
    const local = (i: number) => presentationTime(table, i) - clip.zero;
    // The packet this clip's sound starts with: the one that holds its first frame, else the
    // first whose middle is inside the clip.
    let anchor = -1;
    for (let i = 0; i < table.count; i += 1) {
      if (local(i) <= TIME_EPSILON) anchor = i;
      else break;
    }
    if (anchor >= 0 && local(anchor) + sampleDuration(table, anchor) / 2 <= 0 && k > 0) {
      anchor += 1;
    }
    if (anchor < 0) anchor = 0;
    if (anchor >= table.count || local(anchor) >= clip.length - TIME_EPSILON) return;
    if (!written) {
      for (let i = 0; i < anchor; i += 1) {
        if (local(i) < local(anchor) - preroll - TIME_EPSILON) continue;
        out.index.push(i);
        out.at.push(local(i));
        out.length.push(sampleDuration(table, i));
      }
      cursor = clip.at + local(anchor);
    }
    const ideal = clip.at + local(anchor);
    const half = sampleDuration(table, anchor) / 2;
    if (cursor < ideal - half - TIME_EPSILON) {
      if (written) gaps += ideal - cursor;
      cursor = ideal;
    }
    const end = clip.at + clip.length;
    const last = k === clips.length - 1;
    for (let i = anchor; i < table.count; i += 1) {
      const d = sampleDuration(table, i);
      if (last ? cursor >= total - TIME_EPSILON : cursor + d / 2 > end + TIME_EPSILON) break;
      out.index.push(i);
      out.at.push(cursor);
      out.length.push(d);
      cursor += d;
      written = true;
    }
  });
  const flatAt = picked.flatMap((p) => p.at);
  const flatLength = picked.flatMap((p) => p.length);
  const base = flatAt[0] ?? 0;
  let mediaEnd = 0;
  let seen = 0;
  const tiles = picked.map((p): ConcatAudioTile => {
    const n = p.index.length;
    const tile: ConcatAudioTile = {
      index: Uint32Array.from(p.index),
      dts: new Float64Array(n),
      pts: new Float64Array(n),
      duration: new Float64Array(n),
    };
    for (let j = 0; j < n; j += 1) {
      const t = (p.at[j] ?? 0) - base;
      tile.dts[j] = t;
      tile.pts[j] = t;
      // A gap before the next packet is held by this one, so durations agree with decode times.
      const next = flatAt[seen + 1];
      tile.duration[j] = next !== undefined ? next - (p.at[j] ?? 0) : (flatLength[seen] ?? 0);
      mediaEnd = Math.max(mediaEnd, t + (flatLength[seen] ?? 0));
      seen += 1;
    }
    return tile;
  });
  const mediaTime = -base;
  const edit: EditTiming =
    mediaTime >= 0
      ? { empty: 0, mediaTime, duration: Math.max(0, Math.min(total, mediaEnd - mediaTime)) }
      : {
          empty: -mediaTime,
          mediaTime: 0,
          duration: Math.max(0, Math.min(total + mediaTime, mediaEnd)),
        };
  return { tiles, edit, gaps };
}
