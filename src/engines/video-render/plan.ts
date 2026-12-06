/**
 * Pure planning for a rendered video: what this browser can write, frame timing, bit rates and
 * the size estimate. Runs anywhere; tested in Node across browsers' capabilities.
 */
import { AAC_CODEC, OPUS_CODEC, evenSize as evenSide } from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type Container = 'mp4' | 'webm';
export type VideoCodec = 'avc' | 'vp9' | 'vp8';
export type AudioCodec = 'aac' | 'opus';
export type Quality = 'small' | 'standard' | 'high';

/** What this browser can do, as plain data (see `probeRenderCapabilities`). */
export type RenderCapabilities = {
  /** WebCodecs encoders that accept the size and rate asked about: their codec strings. */
  video: Partial<Record<VideoCodec, string>>;
  /** WebCodecs sound encoders and the sample rate each takes. */
  audio: Partial<Record<AudioCodec, { codec: string; sampleRate: number }>>;
  /**
   * MediaRecorder on a canvas stream: the types it accepts, best first, for a stream with sound
   * (empty without Web Audio's stream destination) and for one without.
   */
  recorder: { withSound: string[]; silent: string[] };
};

export const NO_RENDER_CAPABILITIES: RenderCapabilities = {
  video: {},
  audio: {},
  recorder: { withSound: [], silent: [] },
};

/** Facts a tool words for the person: why the file differs from what was asked, how it was made. */
export type RenderNote =
  /** Written in the other container: the asked one cannot hold a picture this browser encodes. */
  | 'container-changed'
  /** WebM with VP8: this browser has no VP9 encoder. */
  | 'vp8'
  /** Recorded in real time from a playing canvas: it takes as long as the video lasts. */
  | 'real-time'
  /** The sound was left out, as the request allowed. */
  | 'sound-dropped'
  /** The size was made even, which the encoders need. */
  | 'size-rounded'
  /** A recorded WebM whose length could not be written into the file. */
  | 'no-duration';

export type OutputAsk = {
  container: Container;
  /** The video has a sound track to keep. */
  sound: boolean;
  /** The person agreed to a video without sound when the sound cannot be encoded. */
  allowSilent?: boolean;
};

export type Decision =
  | {
      kind: 'encode';
      container: Container;
      video: VideoCodec;
      audio: AudioCodec | null;
      notes: RenderNote[];
    }
  | {
      kind: 'record';
      container: Container;
      mimeType: string;
      sound: boolean;
      /**
       * What WebCodecs cannot encode here, so the canvas is recorded instead: `video` (no picture
       * encoder at all) or `sound` (the picture could be encoded, its sound in neither format).
       */
      missing: 'video' | 'sound';
      notes: RenderNote[];
    }
  | {
      kind: 'refuse';
      /** `no-encoder`: nothing here makes video. `no-sound`: the sound cannot be kept. */
      reason: 'no-encoder' | 'no-sound';
      /** A container in which the sound can be kept, to offer the person. */
      offer: Container | null;
    };

const other = (container: Container): Container => (container === 'mp4' ? 'webm' : 'mp4');

/** The container a MediaRecorder type writes. */
export function containerOfType(type: string): Container | null {
  const base = type.split(';')[0]?.trim().toLowerCase() ?? '';
  if (base === 'video/mp4') return 'mp4';
  if (base === 'video/webm') return 'webm';
  return null;
}

/**
 * Decides what to write: WebCodecs where it can make the picture (H.264 into MP4; VP9, else VP8,
 * into WebM), with AAC sound in MP4 and Opus in WebM. A container that cannot hold the picture is
 * swapped for the other with a note. Sound is never dropped unasked: where the asked container
 * cannot keep it the other is offered, then the real-time recorder is tried, and only with
 * `allowSilent` is a silent file made. Without any WebCodecs encoder, MediaRecorder on a canvas.
 */
export function decideOutput(ask: OutputAsk, caps: RenderCapabilities): Decision {
  const pictureIn = (container: Container): VideoCodec | null =>
    container === 'mp4'
      ? caps.video.avc
        ? 'avc'
        : null
      : caps.video.vp9
        ? 'vp9'
        : caps.video.vp8
          ? 'vp8'
          : null;
  const soundIn = (container: Container): AudioCodec | null =>
    container === 'mp4' ? (caps.audio.aac ? 'aac' : null) : caps.audio.opus ? 'opus' : null;
  const encode = (container: Container, silent: boolean, notes: RenderNote[]): Decision => {
    const video = pictureIn(container) as VideoCodec;
    const extra: RenderNote[] = video === 'vp8' ? ['vp8'] : [];
    return {
      kind: 'encode',
      container,
      video,
      audio: ask.sound && !silent ? soundIn(container) : null,
      notes: [...notes, ...extra, ...(ask.sound && silent ? ['sound-dropped' as const] : [])],
    };
  };
  const asked = ask.container;
  const alternate = other(asked);
  const keepsAll = (container: Container) =>
    pictureIn(container) !== null && (!ask.sound || soundIn(container) !== null);

  const record = (missing: 'video' | 'sound'): Decision | null => {
    const typed = (types: string[], container: Container) =>
      types.find((type) => containerOfType(type) === container);
    const pick = (types: string[], sound: boolean, notes: RenderNote[]): Decision | null => {
      const same = typed(types, asked);
      const swapped = same ? undefined : typed(types, alternate);
      const mimeType = same ?? swapped;
      if (!mimeType) return null;
      return {
        kind: 'record',
        container: same ? asked : alternate,
        mimeType,
        sound,
        missing,
        notes: [...(same ? [] : ['container-changed' as const]), 'real-time', ...notes],
      };
    };
    if (ask.sound) return pick(caps.recorder.withSound, true, []);
    return pick(caps.recorder.silent, false, []);
  };

  if (pictureIn(asked) || pictureIn(alternate)) {
    if (keepsAll(asked)) return encode(asked, false, []);
    if (!pictureIn(asked) && keepsAll(alternate)) {
      return encode(alternate, false, ['container-changed']);
    }
    // The picture can be made; the sound cannot be kept in the asked container.
    if (ask.allowSilent) {
      return pictureIn(asked)
        ? encode(asked, true, [])
        : encode(alternate, true, ['container-changed']);
    }
    if (keepsAll(alternate)) return { kind: 'refuse', reason: 'no-sound', offer: alternate };
    const recorded = record('sound');
    if (recorded) return recorded;
    return { kind: 'refuse', reason: 'no-sound', offer: null };
  }

  const recorded = record('video');
  if (recorded) return recorded;
  if (ask.sound && caps.recorder.silent.length > 0) {
    if (ask.allowSilent) {
      const silent = decideOutput({ ...ask, sound: false }, caps);
      if (silent.kind === 'record') {
        return { ...silent, notes: [...silent.notes, 'sound-dropped'] };
      }
    }
    return { kind: 'refuse', reason: 'no-sound', offer: null };
  }
  return { kind: 'refuse', reason: 'no-encoder', offer: null };
}

/** The `ToolError` for a refusal, in words that name what still works. */
export function refusalError(decision: Extract<Decision, { kind: 'refuse' }>, asked: Container) {
  if (decision.reason === 'no-encoder') {
    return new ToolError(s.noEncoder, { detail: s.noEncoderDetail });
  }
  const detail =
    decision.offer === 'webm'
      ? s.offerWebm
      : decision.offer === 'mp4'
        ? s.offerMp4
        : s.noSoundAnywhere;
  return new ToolError(asked === 'mp4' ? s.noSoundMp4 : s.noSoundWebm, { detail });
}

/** The Opus frame asked for (WebCodecs' default, made explicit so packet times are known). */
export const OPUS_FRAME_MICROSECONDS = 20_000;

/** Samples in one encoded sound packet: AAC-LC frames are always 1024; Opus as asked. */
export function soundFrameSamples(codec: AudioCodec, sampleRate: number): number {
  return codec === 'aac' ? 1024 : Math.round((sampleRate * OPUS_FRAME_MICROSECONDS) / 1e6);
}

/** Seconds between keyframes, so a player can seek without decoding far. */
export const KEYFRAME_SECONDS = 2;
/** Frames waiting in the encoder before the next is drawn: phones run out of frames. */
export const MAX_QUEUE = 3;
/** The longest video this engine renders. Tools declare their own, lower, limits. */
export const MAX_SECONDS = 30 * 60;
export const MIN_FRAME_RATE = 1;
export const MAX_FRAME_RATE = 60;
/** Encoders and phones: no side under 16 or over 3840 pixels. */
export const MIN_SIDE = 16;
export const MAX_SIDE = 3840;

/** How many frames a video of `seconds` has at `frameRate`: at least one. */
export function frameCount(seconds: number, frameRate: number): number {
  return Math.max(1, Math.round(seconds * frameRate));
}

/**
 * The timestamp of frame `index` in microseconds, computed from the index so a long video does
 * not drift (adding a rounded duration frame after frame would).
 */
export function frameTimestamp(index: number, frameRate: number): number {
  return Math.round((index * 1e6) / frameRate);
}

/** How long frame `index` is shown, in microseconds: the gap to the next timestamp. */
export function frameDuration(index: number, frameRate: number): number {
  return frameTimestamp(index + 1, frameRate) - frameTimestamp(index, frameRate);
}

/** Frames between keyframes at this rate. */
export function keyframeInterval(frameRate: number): number {
  return Math.max(1, Math.round(KEYFRAME_SECONDS * frameRate));
}

export function isKeyframe(index: number, frameRate: number): boolean {
  return index % keyframeInterval(frameRate) === 0;
}

/** Even sides (4:2:0 video needs them), never under the minimum. */
export function evenSize(width: number, height: number): { width: number; height: number } {
  const even = (side: number) => Math.max(MIN_SIDE, evenSide(side));
  return { width: even(width), height: even(height) };
}

const BITS_PER_PIXEL: Record<Quality, number> = { small: 0.04, standard: 0.08, high: 0.16 };

/**
 * The video bit rate for a quality: bits per pixel per frame, counted in full up to 30 frames a
 * second and at half beyond (higher rates differ less from frame to frame), kept between
 * 250 kb/s and 25 Mb/s. Slideshows and still pictures come out well under it: the encoders are
 * asked for a variable rate.
 */
export function videoBitrate(
  width: number,
  height: number,
  frameRate: number,
  quality: Quality,
): number {
  const rate = Math.min(frameRate, 30) + Math.max(0, frameRate - 30) / 2;
  const bits = width * height * rate * BITS_PER_PIXEL[quality];
  return Math.round(Math.min(25_000_000, Math.max(250_000, bits)));
}

/** Sound bit rate: 96 kb/s a channel, at most two channels. */
export function audioBitrate(channels: number): number {
  return 96_000 * Math.min(2, Math.max(1, channels));
}

/**
 * An upper estimate of the file's size: the bit rates for the length, plus 2% and 4 KB for the
 * container. A variable-rate encoder usually writes less for pictures that change little.
 */
export function estimateBytes(input: {
  seconds: number;
  videoBitrate: number;
  audioBitrate: number;
}): number {
  const media = (input.seconds * (input.videoBitrate + input.audioBitrate)) / 8;
  return Math.ceil(media * 1.02 + 4096);
}

export type RenderShape = {
  width: number;
  height: number;
  frameRate: number;
  seconds: number;
};

/**
 * Checks and normalises the shape of a video: sides made even (a note says so), the length
 * capped. Sizes and rates out of range are a mistake in the calling tool (a `RangeError`); a
 * length over the cap is the person's (a `ToolError`).
 */
export function shapeRender(
  shape: RenderShape,
  maxSeconds = MAX_SECONDS,
): RenderShape & { frames: number; notes: RenderNote[] } {
  const { width, height, frameRate, seconds } = shape;
  for (const side of [width, height]) {
    if (!Number.isFinite(side) || side < MIN_SIDE || side > MAX_SIDE) {
      throw new RangeError(`Video sides must be ${MIN_SIDE} to ${MAX_SIDE} pixels.`);
    }
  }
  if (!(frameRate >= MIN_FRAME_RATE && frameRate <= MAX_FRAME_RATE)) {
    throw new RangeError(`Frame rate must be ${MIN_FRAME_RATE} to ${MAX_FRAME_RATE}.`);
  }
  if (!(seconds > 0) || !Number.isFinite(seconds)) {
    throw new RangeError('A video must last longer than zero seconds.');
  }
  const cap = Math.min(maxSeconds, MAX_SECONDS);
  if (seconds > cap + 1e-9) {
    throw new ToolError(s.tooLong(Math.floor(cap / 60)), { detail: s.tooLongDetail });
  }
  const even = evenSize(width, height);
  const rounded = even.width !== width || even.height !== height;
  const frames = frameCount(seconds, frameRate);
  return {
    ...even,
    frameRate,
    seconds: frames / frameRate,
    frames,
    notes: rounded ? ['size-rounded'] : [],
  };
}

/** File extension and MIME type for a container (a recorder's type may name codecs too). */
export function fileTypeOf(container: Container): { extension: string; mimeType: string } {
  return container === 'mp4'
    ? { extension: 'mp4', mimeType: 'video/mp4' }
    : { extension: 'webm', mimeType: 'video/webm' };
}

/** The codec string to ask a sound encoder for. */
export function audioCodecString(codec: AudioCodec): string {
  return codec === 'aac' ? AAC_CODEC : OPUS_CODEC;
}
