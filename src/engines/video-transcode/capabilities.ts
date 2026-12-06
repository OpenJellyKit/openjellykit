/**
 * Asking the browser what it can do, never assuming: `isConfigSupported` for each encoder and
 * decoder at the sizes and rates the job needs, then, for a video encoder it says yes to, a real
 * encode of a few frames decoded back (`proveVideoEncoder`). Some browsers say yes and then fail
 * every frame (WebKit on Linux without its encoder plugins) or never answer at all; proving the
 * path first lets the plan say plainly that this browser cannot re-encode, before any work
 * starts. Works in a window or a worker.
 */
import {
  AAC_CODEC,
  AVC_PROFILES,
  OPUS_CODEC,
  avcCodecString,
  avcLevel,
  vp9CodecString,
} from './codecs';
import { probeSize } from './plan';
import type { Capabilities, JobRequest, SourceFacts } from './types';

/** How long one proof may take before the encoder counts as not working. */
export const PROOF_SECONDS = 6;
/** How long all the proofs of one capabilities check may take together. */
const PROOF_BUDGET_SECONDS = 10;
const PROOF_FRAMES = 6;
const PROOF_WIDTH = 320;
const PROOF_HEIGHT = 240;
const PROOF_RATE = 30;
const PROOF_BITRATE = 300_000;
const PROOF_AVC_LEVEL = avcLevel(PROOF_WIDTH, PROOF_HEIGHT, PROOF_RATE, PROOF_BITRATE);
const PROOF_VP9_LEVEL =
  vp9CodecString(PROOF_WIDTH, PROOF_HEIGHT, PROOF_BITRATE).split('.')[2] ?? '20';

/**
 * Ensures a codec string's level can hold the `PROOF_WIDTH × PROOF_HEIGHT @ PROOF_RATE` test
 * frames. A smaller or slower clip produces a lower level (such as H.264 1.0/1.1 or VP9 1.0)
 * that strict encoders (WebKit on Linux via GStreamer) reject when configured at 320 × 240 @ 30.
 */
function proofCodec(codec: string): string {
  const avc = /^(avc1\.[0-9a-f]{4})([0-9a-f]{2})$/i.exec(codec);
  if (avc) {
    const level = parseInt(avc[2]!, 16);
    if (level < PROOF_AVC_LEVEL) {
      return `${avc[1]}${PROOF_AVC_LEVEL.toString(16).padStart(2, '0')}`;
    }
  }
  const vp9 = /^(vp09\.[0-9]{2}\.)([0-9]{2})(\..+)$/i.exec(codec);
  if (vp9 && Number(vp9[2]) < Number(PROOF_VP9_LEVEL)) {
    return `${vp9[1]}${PROOF_VP9_LEVEL}${vp9[3]}`;
  }
  return codec;
}

/** Proofs already made in this page or worker: the answer does not change during a visit. */
const proofs = new Map<string, Promise<boolean>>();

/** Forgets the proofs made so far. For tests. */
export function resetVideoProofs(): void {
  proofs.clear();
}

function close(codec: { state: string; close(): void } | null): void {
  try {
    if (codec && codec.state !== 'closed') codec.close();
  } catch {
    // Already unusable: nothing more to release.
  }
}

/** A plain I420 frame, a different shade each time so the encoder has something to encode. */
function proofFrame(index: number): VideoFrame {
  const luma = PROOF_WIDTH * PROOF_HEIGHT;
  const data = new Uint8Array(luma * 1.5);
  data.fill(40 + index * 30, 0, luma);
  data.fill(128, luma);
  const step = Math.round(1e6 / PROOF_RATE);
  return new VideoFrame(data, {
    format: 'I420',
    codedWidth: PROOF_WIDTH,
    codedHeight: PROOF_HEIGHT,
    timestamp: index * step,
    duration: step,
  });
}

type Outcome = { proven: boolean; timedOut: boolean };

async function encodeAndDecode(
  config: VideoEncoderConfig,
  made: { encoder: VideoEncoder | null; decoder: VideoDecoder | null },
): Promise<boolean> {
  const chunks: EncodedVideoChunk[] = [];
  let decoderConfig: VideoDecoderConfig | undefined;
  let failed = false;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      chunks.push(chunk);
      decoderConfig ??= meta?.decoderConfig;
    },
    error: () => {
      failed = true;
    },
  });
  made.encoder = encoder;
  encoder.configure({
    ...config,
    codec: proofCodec(config.codec),
    width: PROOF_WIDTH,
    height: PROOF_HEIGHT,
    bitrate: PROOF_BITRATE,
    framerate: PROOF_RATE,
  });
  for (let index = 0; index < PROOF_FRAMES; index += 1) {
    if (failed || encoder.state !== 'configured') break;
    const frame = proofFrame(index);
    try {
      encoder.encode(frame, { keyFrame: index === 0 });
    } finally {
      frame.close();
    }
  }
  if (failed || encoder.state !== 'configured') return false;
  await encoder.flush();
  if (failed || chunks.length !== PROOF_FRAMES || !decoderConfig) return false;
  let decoded = 0;
  const decoder = new VideoDecoder({
    output: (frame) => {
      decoded += 1;
      frame.close();
    },
    error: () => {
      failed = true;
    },
  });
  made.decoder = decoder;
  decoder.configure(decoderConfig);
  for (const chunk of chunks) {
    if (failed || decoder.state !== 'configured') break;
    decoder.decode(chunk);
  }
  if (failed || decoder.state !== 'configured') return false;
  await decoder.flush();
  return !failed && decoded === PROOF_FRAMES;
}

async function prove(config: VideoEncoderConfig, seconds: number): Promise<Outcome> {
  const made: { encoder: VideoEncoder | null; decoder: VideoDecoder | null } = {
    encoder: null,
    decoder: null,
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Outcome>((resolve) => {
    timer = setTimeout(() => resolve({ proven: false, timedOut: true }), seconds * 1000);
  });
  const work = encodeAndDecode(config, made).then(
    (proven) => ({ proven, timedOut: false }),
    () => ({ proven: false, timedOut: false }),
  );
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
    close(made.encoder);
    close(made.decoder);
  }
}

/**
 * Whether an encoder that `isConfigSupported` accepted really works: a few small frames are
 * encoded with it and decoded back, and every one must come back within `seconds`. The answer is
 * kept for the visit; one cut short by `seconds` alone is not, so a busy moment is asked again.
 */
export async function proveVideoEncoder(
  config: VideoEncoderConfig,
  seconds = PROOF_SECONDS,
): Promise<boolean> {
  if (typeof VideoEncoder !== 'function' || typeof VideoDecoder !== 'function') return false;
  const key = JSON.stringify([
    proofCodec(config.codec),
    config.hardwareAcceleration ?? 'no-preference',
  ]);
  const known = proofs.get(key);
  if (known) return known;
  if (seconds <= 0) return false;
  const outcome = prove(config, seconds);
  const answer = outcome.then((result) => result.proven);
  proofs.set(key, answer);
  const result = await outcome;
  if (result.timedOut && seconds < PROOF_SECONDS) proofs.delete(key);
  return result.proven;
}

async function supported(check: (() => Promise<{ supported?: boolean }>) | null): Promise<boolean> {
  if (!check) return false;
  try {
    return (await check()).supported === true;
  } catch {
    return false;
  }
}

async function videoEncoder(
  codec: string,
  width: number,
  height: number,
  frameRate: number,
  bitrate: number,
  deadline: number,
  onFailedTest: () => void,
): Promise<{ codec: string; hardware: boolean } | null> {
  if (typeof VideoEncoder !== 'function') return null;
  const base: VideoEncoderConfig = {
    codec,
    width,
    height,
    framerate: frameRate,
    bitrate,
    ...(codec.startsWith('avc1') ? { avc: { format: 'avc' as const } } : {}),
  };
  for (const hardware of [true, false]) {
    const config: VideoEncoderConfig = {
      ...base,
      hardwareAcceleration: hardware ? 'prefer-hardware' : 'no-preference',
    };
    if (!(await supported(() => VideoEncoder.isConfigSupported(config)))) continue;
    const left = Math.min(PROOF_SECONDS, (deadline - Date.now()) / 1000);
    if (await proveVideoEncoder(config, left)) return { codec, hardware };
    onFailedTest();
  }
  return null;
}

/** Which audio rate and channel count an encoder takes for this source, or null. */
async function audioEncoder(
  codec: string,
  rates: number[],
  channels: number,
): Promise<{ codec: string; sampleRate: number; channels: number } | null> {
  if (typeof AudioEncoder !== 'function') return null;
  for (const count of channels > 2 ? [channels, 2] : [channels]) {
    for (const sampleRate of rates) {
      const config: AudioEncoderConfig = {
        codec,
        sampleRate,
        numberOfChannels: count,
        bitrate: Math.min(192_000, 64_000 * count),
      };
      if (await supported(() => AudioEncoder.isConfigSupported(config))) {
        return { codec, sampleRate, channels: count };
      }
    }
  }
  return null;
}

/**
 * What this browser can do for `facts` and `request`. `playsInElement` is the page's answer
 * (a <video> exists only there); pass it in from a window, or leave it false in a worker.
 */
export async function probeCapabilities(
  facts: SourceFacts,
  request: JobRequest,
  playsInElement = false,
): Promise<Capabilities> {
  const webCodecs = typeof VideoEncoder === 'function' && typeof VideoDecoder === 'function';
  const caps: Capabilities = {
    webCodecs,
    decodeVideo: false,
    decodeAudio: false,
    playsInElement,
    encodeVideo: {},
    encodeAudio: {},
  };
  const video = facts.video;
  if (!webCodecs || !video) return caps;
  const size = probeSize(video, request);
  const bitrate = Math.max(500_000, Math.round(size.width * size.height * size.frameRate * 0.1));
  const deadline = Date.now() + PROOF_BUDGET_SECONDS * 1000;
  const failedTest = () => {
    caps.encoderFailedTest = true;
  };
  if (facts.demuxed && video.codec) {
    caps.decodeVideo = await supported(() =>
      VideoDecoder.isConfigSupported({
        codec: video.codec,
        codedWidth: video.width,
        codedHeight: video.height,
      }),
    );
  }
  for (const profile of AVC_PROFILES) {
    const found = await videoEncoder(
      avcCodecString(profile, size.width, size.height, size.frameRate, bitrate),
      size.width,
      size.height,
      size.frameRate,
      bitrate,
      deadline,
      failedTest,
    );
    if (found) {
      caps.encodeVideo.avc = found;
      break;
    }
  }
  const vp9 = await videoEncoder(
    vp9CodecString(size.width, size.height, bitrate),
    size.width,
    size.height,
    size.frameRate,
    bitrate,
    deadline,
    failedTest,
  );
  if (vp9) caps.encodeVideo.vp9 = vp9;
  const vp8 = await videoEncoder(
    'vp8',
    size.width,
    size.height,
    size.frameRate,
    bitrate,
    deadline,
    failedTest,
  );
  if (vp8) caps.encodeVideo.vp8 = vp8;

  const audio = facts.audio;
  if (audio) {
    if (facts.demuxed && audio.codec && typeof AudioDecoder === 'function') {
      caps.decodeAudio = await supported(() =>
        AudioDecoder.isConfigSupported({
          codec: audio.codec,
          sampleRate: audio.sampleRate,
          numberOfChannels: audio.channels,
        }),
      );
    }
    const rates = [audio.sampleRate, 48000, 44100].filter((r, i, all) => all.indexOf(r) === i);
    const aac = await audioEncoder(
      AAC_CODEC,
      rates.filter((r) => r === 44100 || r === 48000),
      audio.channels,
    );
    if (aac) caps.encodeAudio.aac = aac;
    const opus = await audioEncoder(OPUS_CODEC, [48000], audio.channels);
    if (opus) caps.encodeAudio.opus = opus;
  }
  return caps;
}
