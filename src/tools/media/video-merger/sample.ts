import { clipFromEncoded, type EncodedClip } from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import { releaseCanvas, type CanvasLike } from '@/lib/files';
import { s } from './strings';

/*
 * Two short clips to try a join with, made on the device: drawn on a canvas and encoded by the
 * browser's own encoder, then written as MP4 files exactly as a camera's would be. Both come from
 * one encoder, the second starting on a keyframe of its own, so they share their decoder settings
 * and can be joined by copying, in the way two clips from one phone can.
 */

const WIDTH = 480;
const HEIGHT = 270;
const RATE = 30;
/** Frames in each clip: two seconds, then a second and a half. */
const FRAMES = [60, 45] as const;
const CODECS = ['avc1.42001f', 'avc1.4d001f', 'avc1.64001f', 'vp09.00.10.08'];

type Scene = { from: string; to: string; ink: string; shape: 'disc' | 'square' };
const SCENES: readonly Scene[] = [
  { from: '#0f766e', to: '#134e4a', ink: '#ccfbf1', shape: 'disc' },
  { from: '#c2410c', to: '#7c2d12', ink: '#ffedd5', shape: 'square' },
];

type Context = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** One frame of a sample clip: a flat scene, the clip's number, and a shape crossing it. */
function drawFrame(context: Context, clip: number, frame: number, frames: number): void {
  const scene = SCENES[clip] ?? SCENES[0];
  if (!scene) return;
  const gradient = context.createLinearGradient(0, 0, WIDTH, HEIGHT);
  gradient.addColorStop(0, scene.from);
  gradient.addColorStop(1, scene.to);
  context.fillStyle = gradient;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = scene.ink;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = '600 120px system-ui, sans-serif';
  context.fillText(String(clip + 1), WIDTH / 2, HEIGHT / 2 - 16);
  context.font = '500 20px system-ui, sans-serif';
  context.fillText(s.sampleCaption(clip + 1), WIDTH / 2, HEIGHT - 58);
  // The shape runs along the bottom once per clip, so the join is plain to see.
  const along = frames > 1 ? frame / (frames - 1) : 0;
  const x = 24 + along * (WIDTH - 48);
  const y = HEIGHT - 24;
  context.globalAlpha = 0.35;
  context.fillRect(24, y - 1, WIDTH - 48, 2);
  context.globalAlpha = 1;
  if (scene.shape === 'disc') {
    context.beginPath();
    context.arc(x, y, 10, 0, Math.PI * 2);
    context.fill();
  } else context.fillRect(x - 9, y - 9, 18, 18);
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function makeCanvas(): { canvas: CanvasLike; context: Context } | null {
  if (typeof OffscreenCanvas === 'function') {
    const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
    const context = canvas.getContext('2d');
    if (context) return { canvas, context };
    releaseCanvas(canvas);
  }
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) {
    releaseCanvas(canvas);
    return null;
  }
  return { canvas, context };
}

type Chunk = EncodedClip['chunks'][number];

/** Encodes both clips with `codec` in one run; null when this encoder cannot do it. */
async function encode(codec: string, signal?: AbortSignal): Promise<EncodedClip[] | null> {
  const avc = codec.startsWith('avc1');
  const config: VideoEncoderConfig = {
    codec,
    width: WIDTH,
    height: HEIGHT,
    bitrate: 900_000,
    framerate: RATE,
    ...(avc ? { avc: { format: 'avc' as const } } : {}),
  };
  const supported = await VideoEncoder.isConfigSupported(config).then(
    (result) => result.supported === true,
    () => false,
  );
  const surface = supported ? makeCanvas() : null;
  if (!surface) return null;
  const step = 1e6 / RATE;
  const firstOfSecond = FRAMES[0];
  const chunks: Chunk[][] = [[], []];
  let description = '';
  let failed = false;
  let encoder: VideoEncoder | null = null;
  try {
    encoder = new VideoEncoder({
      output: (chunk, meta) => {
        const given = meta?.decoderConfig?.description;
        if (given) {
          description = toBase64(
            ArrayBuffer.isView(given)
              ? new Uint8Array(given.buffer, given.byteOffset, given.byteLength)
              : new Uint8Array(given),
          );
        }
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        const index = Math.round(chunk.timestamp / step);
        const clip = index >= firstOfSecond ? 1 : 0;
        chunks[clip]?.push({
          key: chunk.type === 'key',
          // Each clip is a file of its own, so its times start at zero.
          ts: chunk.timestamp - (clip === 1 ? firstOfSecond * step : 0),
          data: toBase64(data),
        });
      },
      error: () => {
        failed = true;
      },
    });
    encoder.configure(config);
    let index = 0;
    for (const [clip, frames] of FRAMES.entries()) {
      for (let frame = 0; frame < frames; frame += 1) {
        signal?.throwIfAborted();
        if (failed || encoder.state !== 'configured') return null;
        drawFrame(surface.context, clip, frame, frames);
        const picture = new VideoFrame(surface.canvas, {
          timestamp: Math.round(index * step),
          duration: Math.round(step),
        });
        try {
          // A keyframe a second, and one where the second clip begins: it becomes its first frame.
          encoder.encode(picture, { keyFrame: frame % RATE === 0 });
        } finally {
          picture.close();
        }
        index += 1;
        // The encoder works while the page stays responsive.
        if (index % 15 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    await encoder.flush();
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  } finally {
    if (encoder && encoder.state !== 'closed') encoder.close();
    releaseCanvas(surface.canvas);
  }
  // Every frame of each clip, the first a keyframe, in the order shown: an encoder that reorders
  // its frames would need decode times these plain files do not carry.
  const complete = chunks.every(
    (list, clip) =>
      list.length === FRAMES[clip] &&
      list[0]?.key === true &&
      list.every((chunk, i) => i === 0 || chunk.ts > (list[i - 1]?.ts ?? 0)),
  );
  if (failed || !complete || (avc && !description)) return null;
  return chunks.map((list) => ({
    codec,
    description,
    width: WIDTH,
    height: HEIGHT,
    rate: RATE,
    chunks: list,
  }));
}

/**
 * Two sample clips as MP4 files. Throws a `ToolError` in plain words where this browser has no
 * video encoder to make them with.
 */
export async function makeSampleClips(signal?: AbortSignal): Promise<File[]> {
  if (typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function') {
    throw new ToolError(s.sampleNeedsEncoder);
  }
  for (const codec of CODECS) {
    const clips = await encode(codec, signal);
    if (!clips) continue;
    const files: File[] = [];
    for (const [index, clip] of clips.entries()) {
      const bytes = await clipFromEncoded(clip);
      files.push(new File([bytes as BlobPart], s.sampleFileName(index + 1), { type: 'video/mp4' }));
    }
    return files;
  }
  throw new ToolError(s.sampleNeedsEncoder);
}
