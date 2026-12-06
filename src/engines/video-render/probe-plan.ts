/**
 * What to ask a browser before rendering, and what its answers mean. Pure: the asking happens in
 * the page (`askEncodersInPage`), so a tool and a browser test make exactly the same check.
 */
import { SILENT_VIDEO_CANDIDATES, VIDEO_CANDIDATES } from '@/engines/media-capture';
import { AAC_CODEC, OPUS_CODEC, avcCodecString, vp9CodecString } from '@/engines/video-transcode';
import {
  OPUS_FRAME_MICROSECONDS,
  type AudioCodec,
  type RenderCapabilities,
  type VideoCodec,
} from './plan';

/*
 * Baseline first: it has no B-frames, so every encoder hands frames back in the order they are
 * shown. Main and High let an encoder reorder them, and an MP4 written here cannot carry the
 * negative offsets that would need.
 */
const RENDER_AVC_PROFILES = ['42', '4d', '64'] as const;

export type ProbeInput = { width: number; height: number; frameRate: number; channels: number };

/** The configurations the encoders are asked about: the ones a render then uses. */
export type ProbeCandidates = {
  video: {
    family: VideoCodec;
    config: {
      codec: string;
      width: number;
      height: number;
      framerate: number;
      bitrate: number;
      bitrateMode: 'variable';
      latencyMode: 'quality';
      avc?: { format: 'avc' };
    };
  }[];
  audio: {
    family: AudioCodec;
    config: {
      codec: string;
      sampleRate: number;
      numberOfChannels: number;
      bitrate: number;
      opus?: { frameDuration: number };
    };
  }[];
  recorder: { silent: string[]; withSound: string[] };
};

/** One answer per candidate, in order, and whether a canvas can be recorded at all. */
export type ProbeAnswers = {
  video: boolean[];
  audio: boolean[];
  canvasRecorder: boolean;
  audioStream: boolean;
  recorder: { silent: boolean[]; withSound: boolean[] };
};

export function renderProbeCandidates(input: ProbeInput): ProbeCandidates {
  const { width, height, frameRate } = input;
  const video = (family: VideoCodec, codec: string): ProbeCandidates['video'][number] => ({
    family,
    config: {
      codec,
      width,
      height,
      framerate: frameRate,
      bitrate: Math.max(500_000, Math.round(width * height * frameRate * 0.08)),
      bitrateMode: 'variable',
      latencyMode: 'quality',
      ...(family === 'avc' ? { avc: { format: 'avc' as const } } : {}),
    },
  });
  const channels = Math.min(2, Math.max(0, Math.floor(input.channels)));
  const audio = (family: AudioCodec, codec: string, sampleRate: number) => ({
    family,
    config: {
      codec,
      sampleRate,
      numberOfChannels: channels,
      bitrate: 128_000,
      ...(family === 'opus' ? { opus: { frameDuration: OPUS_FRAME_MICROSECONDS } } : {}),
    },
  });
  return {
    video: [
      ...RENDER_AVC_PROFILES.map((profile) =>
        video('avc', avcCodecString(profile, width, height, frameRate)),
      ),
      video('vp9', vp9CodecString(width, height)),
      video('vp8', 'vp8'),
    ],
    audio:
      channels > 0
        ? [
            audio('aac', AAC_CODEC, 48_000),
            audio('aac', AAC_CODEC, 44_100),
            audio('opus', OPUS_CODEC, 48_000),
          ]
        : [],
    recorder: { silent: [...SILENT_VIDEO_CANDIDATES], withSound: [...VIDEO_CANDIDATES] },
  };
}

/** The capabilities the answers describe: for each family, the first configuration accepted. */
export function capabilitiesFromAnswers(
  candidates: ProbeCandidates,
  answers: ProbeAnswers,
): RenderCapabilities {
  const caps: RenderCapabilities = {
    video: {},
    audio: {},
    recorder: { withSound: [], silent: [] },
  };
  candidates.video.forEach(({ family, config }, index) => {
    if (answers.video[index] === true && caps.video[family] === undefined) {
      caps.video[family] = config.codec;
    }
  });
  candidates.audio.forEach(({ family, config }, index) => {
    if (answers.audio[index] === true && caps.audio[family] === undefined) {
      caps.audio[family] = { codec: config.codec, sampleRate: config.sampleRate };
    }
  });
  if (answers.canvasRecorder) {
    caps.recorder.silent = candidates.recorder.silent.filter(
      (_, index) => answers.recorder.silent[index] === true,
    );
    caps.recorder.withSound = answers.audioStream
      ? candidates.recorder.withSound.filter(
          (_, index) => answers.recorder.withSound[index] === true,
        )
      : [];
  }
  return caps;
}
