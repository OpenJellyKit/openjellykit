/**
 * The WebCodecs path: frames drawn on a canvas are encoded faster than real time, with a bounded
 * queue and every VideoFrame closed; the sound is encoded first, held as small packets, and
 * written between the frames in time order. Browser only.
 */
import type { AudioData as Pcm } from '@/engines/audio-buffer';
import {
  bytesOf,
  createSink,
  until,
  type DecoderConfigMeta,
  type Sink,
} from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import {
  MAX_QUEUE,
  audioBitrate,
  audioCodecString,
  frameDuration,
  frameTimestamp,
  isKeyframe,
  OPUS_FRAME_MICROSECONDS,
  soundFrameSamples,
  type AudioCodec,
  type Container,
  type VideoCodec,
} from './plan';
import { soundPieces } from './soundtrack';
import { s } from './strings';
import type { DrawFrame, RenderContext } from './types';

type Packet = { data: Uint8Array; pts: number; duration: number; config?: DecoderConfigMeta };

/** Sound samples per piece handed to the encoder: a tenth of a second at 48 kHz. */
const SOUND_PIECE = 4800;

async function encodeSound(
  sound: Pcm,
  codec: AudioCodec,
  signal: AbortSignal | undefined,
): Promise<Packet[]> {
  const packets: Packet[] = [];
  let failure: unknown = null;
  let written = 0;
  const frameSamples = soundFrameSamples(codec, sound.sampleRate);
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      // Times come from the packet count: every packet holds one codec frame, and not every
      // browser reports a packet's own length (some give the length of the piece handed in).
      const decoder = meta?.decoderConfig;
      packets.push({
        data,
        pts: (written * frameSamples) / sound.sampleRate,
        duration: frameSamples / sound.sampleRate,
        config: decoder
          ? {
              codec: decoder.codec,
              description: bytesOf(decoder.description),
              sampleRate: decoder.sampleRate,
              numberOfChannels: decoder.numberOfChannels,
            }
          : undefined,
      });
      written += 1;
    },
    error: (error) => {
      failure ??= error;
    },
  });
  const channels = sound.channels.length;
  try {
    encoder.configure({
      codec: audioCodecString(codec),
      sampleRate: sound.sampleRate,
      numberOfChannels: channels,
      bitrate: audioBitrate(channels),
      ...(codec === 'opus' ? { opus: { frameDuration: OPUS_FRAME_MICROSECONDS } } : {}),
    });
    for (const { offset, planes } of soundPieces(sound, SOUND_PIECE)) {
      await until(
        () => encoder.encodeQueueSize < MAX_QUEUE * 4,
        () => failure,
      );
      if (failure) break;
      signal?.throwIfAborted();
      const frames = planes[0]?.length ?? 0;
      const data = new Float32Array(frames * channels);
      planes.forEach((plane, c) => data.set(plane, c * frames));
      const audio = new AudioData({
        format: 'f32-planar',
        sampleRate: sound.sampleRate,
        numberOfFrames: frames,
        numberOfChannels: channels,
        timestamp: Math.round((offset / sound.sampleRate) * 1e6),
        data,
      });
      try {
        encoder.encode(audio);
      } finally {
        audio.close();
      }
    }
    if (!failure) await encoder.flush().catch((error: unknown) => (failure ??= error));
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  signal?.throwIfAborted();
  if (failure) throw new ToolError(s.soundFailed, { detail: s.soundFailedDetail, cause: failure });
  return packets;
}

export type EncodeJob = {
  container: Container;
  video: VideoCodec;
  codecString: string;
  width: number;
  height: number;
  frameRate: number;
  frames: number;
  bitrate: number;
  audio: { codec: AudioCodec; sound: Pcm } | null;
  draw: DrawFrame;
  maxBytes: number;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
};

function newCanvas(
  width: number,
  height: number,
): {
  canvas: HTMLCanvasElement;
  context: RenderContext;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new ToolError(s.encodeFailed, { detail: s.encodeFailedDetail });
  return { canvas, context };
}

/** Draws every frame and writes the file. Returns its pieces, in order. */
export async function encodeVideoFile(job: EncodeJob): Promise<Uint8Array[]> {
  const { signal } = job;
  const packets = job.audio ? await encodeSound(job.audio.sound, job.audio.codec, signal) : [];
  const sink: Sink = await createSink(
    job.container,
    { codec: job.video, width: job.width, height: job.height },
    job.audio
      ? {
          codec: job.audio.codec,
          sampleRate: job.audio.sound.sampleRate,
          channels: job.audio.sound.channels.length,
        }
      : null,
  );
  signal?.throwIfAborted();

  let bytes = packets.reduce((sum, packet) => sum + packet.data.length, 0);
  let nextPacket = 0;
  /** Writes the sound packets that start before `time` (seconds), so the tracks interleave. */
  const soundUntil = (time: number) => {
    while (nextPacket < packets.length) {
      const packet = packets[nextPacket] as Packet;
      if (packet.pts > time) break;
      sink.addAudio(packet.data, packet.pts, packet.duration, packet.config);
      nextPacket += 1;
    }
  };

  let failure: unknown = null;
  let lastPts = -Infinity;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (failure) return;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      bytes += data.length;
      if (bytes > job.maxBytes) {
        failure = new ToolError(s.outputTooLarge(Math.round(job.maxBytes / 1024 / 1024)), {
          detail: s.outputTooLargeDetail,
        });
        return;
      }
      const pts = chunk.timestamp / 1e6;
      // A frame handed back out of order (a B-frame) cannot be written here: stop and say so,
      // rather than leave a hole in the video.
      if (pts < lastPts) {
        failure = new Error('The encoder reordered frames.');
        return;
      }
      lastPts = pts;
      const decoder = meta?.decoderConfig;
      try {
        soundUntil(pts);
        sink.addVideo(
          data,
          chunk.type === 'key',
          pts,
          (chunk.duration ?? 0) / 1e6,
          undefined,
          decoder
            ? {
                codec: decoder.codec,
                description: bytesOf(decoder.description),
                codedWidth: decoder.codedWidth,
                codedHeight: decoder.codedHeight,
              }
            : undefined,
        );
      } catch (error) {
        failure = error;
      }
    },
    error: (error) => {
      failure ??= error;
    },
  });
  const { canvas, context } = newCanvas(job.width, job.height);
  try {
    encoder.configure({
      codec: job.codecString,
      width: job.width,
      height: job.height,
      bitrate: job.bitrate,
      framerate: job.frameRate,
      bitrateMode: 'variable',
      latencyMode: 'quality',
      ...(job.video === 'avc' ? { avc: { format: 'avc' as const } } : {}),
    });
    for (let index = 0; index < job.frames; index += 1) {
      await until(
        () => encoder.encodeQueueSize < MAX_QUEUE,
        () => failure,
      );
      if (failure) break;
      signal?.throwIfAborted();
      context.save();
      try {
        await job.draw(context, index / job.frameRate, index);
      } finally {
        context.restore();
      }
      signal?.throwIfAborted();
      const frame = new VideoFrame(canvas, {
        timestamp: frameTimestamp(index, job.frameRate),
        duration: frameDuration(index, job.frameRate),
      });
      try {
        encoder.encode(frame, { keyFrame: isKeyframe(index, job.frameRate) });
      } finally {
        frame.close();
      }
      job.onProgress?.((index + 1) / job.frames);
    }
    if (!failure) await encoder.flush().catch((error: unknown) => (failure ??= error));
  } finally {
    if (encoder.state !== 'closed') encoder.close();
    canvas.width = 0;
    canvas.height = 0;
  }
  signal?.throwIfAborted();
  if (failure) {
    if (failure instanceof ToolError) throw failure;
    throw new ToolError(s.encodeFailed, { detail: s.encodeFailedDetail, cause: failure });
  }
  soundUntil(Infinity);
  return sink.finish();
}
