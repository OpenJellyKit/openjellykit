/**
 * Video render engine: draw frames on a canvas, add a sound track, write an MP4 or WebM file.
 * WebCodecs where the browser has it, faster than real time; otherwise MediaRecorder on the
 * canvas, in real time; otherwise a `ToolError` in plain words before any work. The decision,
 * frame timing, bit rates and estimates are pure. See README.md.
 */
import {
  NO_RENDER_CAPABILITIES,
  decideOutput,
  fileTypeOf,
  refusalError,
  shapeRender,
  videoBitrate,
  type RenderCapabilities,
} from './plan';
import type { RenderReport, RenderRequest, RenderResult } from './types';

export {
  OPUS_FRAME_MICROSECONDS,
  soundFrameSamples,
  KEYFRAME_SECONDS,
  MAX_FRAME_RATE,
  MAX_QUEUE,
  MAX_SECONDS,
  MAX_SIDE,
  MIN_FRAME_RATE,
  MIN_SIDE,
  NO_RENDER_CAPABILITIES,
  audioBitrate,
  containerOfType,
  decideOutput,
  estimateBytes,
  evenSize,
  fileTypeOf,
  frameCount,
  frameDuration,
  frameTimestamp,
  isKeyframe,
  keyframeInterval,
  refusalError,
  shapeRender,
  videoBitrate,
  type AudioCodec,
  type Container,
  type Decision,
  type OutputAsk,
  type Quality,
  type RenderCapabilities,
  type RenderNote,
  type RenderShape,
  type VideoCodec,
} from './plan';
export {
  LOOP_JOIN_SECONDS,
  fitSoundtrack,
  prepareSound,
  soundPieces,
  toTwoChannels,
  type FitMode,
} from './soundtrack';
export { probeVideoInPage, type VideoProbe } from './fixtures';
export { askEncodersInPage } from './ask';
export {
  capabilitiesFromAnswers,
  renderProbeCandidates,
  type ProbeAnswers,
  type ProbeCandidates,
  type ProbeInput,
} from './probe-plan';
export { setWebmDuration } from './webm-duration';
export type * from './types';

/** The largest file a render may grow to by default: what a phone can hold beside the page. */
export const MAX_OUTPUT_BYTES = 1024 * 1024 * 1024;

/** What this browser can encode and record at this size and rate (see `RenderCapabilities`). */
export async function probeRenderCapabilities(input: {
  width: number;
  height: number;
  frameRate: number;
  channels: number;
}): Promise<RenderCapabilities> {
  if (typeof document === 'undefined') return NO_RENDER_CAPABILITIES;
  const { probeRenderCapabilities: probe } = await import('./capabilities');
  return probe(input);
}

/**
 * Renders a video: decides what this browser can write (refusing in words before any frame is
 * drawn), then encodes with WebCodecs or records in real time. The sound, if any, is mixed to at
 * most two channels and resampled for the encoder; it should already be fitted to the length.
 */
export async function renderVideo(request: RenderRequest): Promise<RenderResult> {
  const { signal } = request;
  const shape = shapeRender(
    {
      width: request.width,
      height: request.height,
      frameRate: request.frameRate,
      seconds: request.seconds,
    },
    request.maxSeconds,
  );
  const sound =
    request.sound && (request.sound.channels[0]?.length ?? 0) > 0 ? request.sound : null;
  const channels = sound ? Math.min(2, sound.channels.length) : 0;
  const caps =
    request.capabilities ??
    (await probeRenderCapabilities({
      width: shape.width,
      height: shape.height,
      frameRate: shape.frameRate,
      channels,
    }));
  signal?.throwIfAborted();
  const decision = decideOutput(
    { container: request.container, sound: Boolean(sound), allowSilent: request.allowSilent },
    caps,
  );
  if (decision.kind === 'refuse') throw refusalError(decision, request.container);
  const notes = [...shape.notes, ...decision.notes];
  const bitrate =
    request.videoBitrate ??
    videoBitrate(shape.width, shape.height, shape.frameRate, request.quality ?? 'standard');
  const maxBytes = request.maxBytes ?? MAX_OUTPUT_BYTES;
  request.onStart?.({ method: decision.kind, seconds: shape.seconds, notes });

  if (decision.kind === 'encode') {
    const audioCodec = decision.audio;
    const encoderRate = audioCodec ? caps.audio[audioCodec]?.sampleRate : undefined;
    const prepared =
      sound && audioCodec && encoderRate
        ? (await import('./soundtrack')).prepareSound(sound, encoderRate)
        : null;
    const { encodeVideoFile } = await import('./encode');
    signal?.throwIfAborted();
    const parts = await encodeVideoFile({
      container: decision.container,
      video: decision.video,
      codecString: caps.video[decision.video] as string,
      width: shape.width,
      height: shape.height,
      frameRate: shape.frameRate,
      frames: shape.frames,
      bitrate,
      audio: prepared && audioCodec ? { codec: audioCodec, sound: prepared } : null,
      draw: request.draw,
      maxBytes,
      signal,
      onProgress: request.onProgress,
    });
    const type = fileTypeOf(decision.container);
    const blob = new Blob(parts as Uint8Array<ArrayBuffer>[], { type: type.mimeType });
    const report: RenderReport = {
      method: 'encode',
      container: decision.container,
      mimeType: type.mimeType,
      extension: type.extension,
      videoCodec: decision.video,
      audioCodec: prepared ? audioCodec : null,
      sound: Boolean(prepared),
      width: shape.width,
      height: shape.height,
      frameRate: shape.frameRate,
      frames: shape.frames,
      seconds: shape.seconds,
      bytes: blob.size,
      notes,
    };
    return { blob, report };
  }

  const { recordVideoFile } = await import('./record');
  const recordedSound =
    decision.sound && sound
      ? (await import('./soundtrack')).prepareSound(sound, sound.sampleRate)
      : null;
  signal?.throwIfAborted();
  const recorded = await recordVideoFile({
    mimeType: decision.mimeType,
    width: shape.width,
    height: shape.height,
    frameRate: shape.frameRate,
    frames: shape.frames,
    bitrate,
    sound: recordedSound,
    draw: request.draw,
    maxBytes,
    signal,
    onProgress: request.onProgress,
  });
  const type = fileTypeOf(recorded.container);
  const report: RenderReport = {
    method: 'record',
    container: recorded.container,
    mimeType: type.mimeType,
    extension: type.extension,
    videoCodec: null,
    audioCodec: null,
    sound: decision.sound,
    width: shape.width,
    height: shape.height,
    frameRate: shape.frameRate,
    frames: shape.frames,
    seconds: shape.seconds,
    bytes: recorded.blob.size,
    notes: [
      ...new Set([
        ...(recorded.container !== decision.container ? ['container-changed' as const] : []),
        ...notes,
        ...(recorded.durationWritten ? [] : ['no-duration' as const]),
      ]),
    ],
  };
  return { blob: recorded.blob, report };
}
