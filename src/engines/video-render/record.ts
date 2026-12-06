/**
 * The real-time path, for browsers without a WebCodecs video encoder: the canvas is recorded by
 * MediaRecorder while frames are drawn on time, the sound played into the same stream through
 * Web Audio (never to the speakers). It takes as long as the video lasts. Browser only.
 */
import type { AudioData as Pcm } from '@/engines/audio-buffer';
import {
  createRecorder,
  stopStream,
  type Container as RecordedContainer,
} from '@/engines/media-capture';
import { isAbortError, ToolError } from '@/lib/errors';
import { audioBitrate, containerOfType, type Container } from './plan';
import { s } from './strings';
import type { DrawFrame } from './types';
import { setWebmDuration } from './webm-duration';

export type RecordJob = {
  mimeType: string;
  width: number;
  height: number;
  frameRate: number;
  frames: number;
  bitrate: number;
  sound: Pcm | null;
  draw: DrawFrame;
  maxBytes: number;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
};

export type Recorded = { blob: Blob; container: Container; durationWritten: boolean };

function audioContextClass(): typeof AudioContext | null {
  if (typeof AudioContext === 'function') return AudioContext;
  const legacy = (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return typeof legacy === 'function' ? legacy : null;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, Math.max(0, ms));
    function done() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', done, { once: true });
  });
}

/** Records the frames as they are drawn, on the clock. Returns the file. */
export async function recordVideoFile(job: RecordJob): Promise<Recorded> {
  const { signal } = job;
  const container = containerOfType(job.mimeType) ?? 'webm';
  const canvas = document.createElement('canvas');
  canvas.width = job.width;
  canvas.height = job.height;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new ToolError(s.recordFailed, { detail: s.recordFailedDetail });
  const seconds = job.frames / job.frameRate;

  const draw = async (index: number) => {
    context.save();
    try {
      await job.draw(context, index / job.frameRate, index);
    } finally {
      context.restore();
    }
  };
  let picture: MediaStream | null = null;
  let stream: MediaStream | null = null;
  let audio: AudioContext | null = null;
  let source: AudioBufferSourceNode | null = null;
  let recorder: ReturnType<typeof createRecorder> | null = null;
  let stopped = false;

  try {
    await draw(0);
    signal?.throwIfAborted();

    picture = canvas.captureStream(job.frameRate);
    const tracks = [...picture.getVideoTracks()];
    if (job.sound) {
      const Context = audioContextClass();
      if (!Context) throw new ToolError(s.recordFailed, { detail: s.recordFailedDetail });
      audio = new Context();
      const channels = job.sound.channels;
      const buffer = audio.createBuffer(
        channels.length,
        Math.max(1, channels[0]?.length ?? 0),
        job.sound.sampleRate,
      );
      channels.forEach((channel, c) => buffer.getChannelData(c).set(channel));
      source = audio.createBufferSource();
      source.buffer = buffer;
      const destination = audio.createMediaStreamDestination();
      source.connect(destination);
      tracks.push(...destination.stream.getAudioTracks());
    }
    stream = new MediaStream(tracks);
    recorder = createRecorder(stream, {
      kind: 'video',
      format: { mimeType: job.mimeType, container: container as RecordedContainer },
      timesliceMs: 1000,
      maxBytes: job.maxBytes,
      videoBitsPerSecond: job.bitrate,
      audioBitsPerSecond: job.sound ? audioBitrate(job.sound.channels.length) : undefined,
      stopWhenEnded: [],
    });

    if (audio && audio.state !== 'running') {
      // A browser with no sound output may never start its clock: the sound would be missing.
      const context = audio;
      await Promise.race([context.resume().catch(() => undefined), wait(2000, signal)]);
      signal?.throwIfAborted();
      if (context.state !== 'running') {
        throw new ToolError(s.soundUnavailable, { detail: s.soundUnavailableDetail });
      }
    }
    recorder.start();
    source?.start();
    const started = performance.now();
    let shown = 0;
    for (;;) {
      if (signal?.aborted) break;
      if (recorder.state === 'stopped') break;
      const elapsed = (performance.now() - started) / 1000;
      if (elapsed >= seconds) break;
      // On a slow machine frames are skipped, never delayed: the picture keeps to the clock.
      const index = Math.min(job.frames - 1, Math.floor(elapsed * job.frameRate));
      if (index !== shown) {
        await draw(index);
        shown = index;
      }
      job.onProgress?.(Math.min(1, elapsed / seconds));
      const next = (index + 1) / job.frameRate;
      await wait((next - (performance.now() - started) / 1000) * 1000, signal);
    }
    recorder.stop();
    stopped = true;
    const recording = await recorder.done;
    signal?.throwIfAborted();
    if (recording.reason === 'size-limit') {
      throw new ToolError(s.outputTooLarge(Math.round(job.maxBytes / 1024 / 1024)), {
        detail: s.outputTooLargeDetail,
      });
    }
    if (recording.reason !== 'user' || recording.bytes === 0) {
      throw recording.error ?? new ToolError(s.recordFailed, { detail: s.recordFailedDetail });
    }
    job.onProgress?.(1);
    const written = recording.container === 'mp4' ? 'mp4' : 'webm';
    if (written === 'webm') {
      const bytes = new Uint8Array(await recording.blob.arrayBuffer());
      const fixed = setWebmDuration(bytes, recording.durationMs / 1000 || seconds);
      if (fixed) {
        return {
          blob: new Blob([fixed as Uint8Array<ArrayBuffer>], { type: 'video/webm' }),
          container: 'webm',
          durationWritten: true,
        };
      }
      return { blob: recording.blob, container: 'webm', durationWritten: false };
    }
    return { blob: recording.blob, container: written, durationWritten: true };
  } catch (error) {
    if (isAbortError(error) || error instanceof ToolError) throw error;
    throw new ToolError(s.recordFailed, { detail: s.recordFailedDetail, cause: error });
  } finally {
    if (recorder && !stopped) {
      recorder.stop();
      void recorder.done;
    }
    try {
      source?.stop();
    } catch {
      // Never started: nothing to stop.
    }
    if (stream) stopStream(stream);
    if (picture) stopStream(picture);
    void audio?.close().catch(() => undefined);
    canvas.width = 0;
    canvas.height = 0;
  }
}
