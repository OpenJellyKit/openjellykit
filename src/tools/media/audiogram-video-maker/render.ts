/**
 * The audiogram in the browser: the sound decoded once (for the waveform and the sound track),
 * the cover drawn once at its size, and a painter that draws any moment of the video, used for
 * the preview and for every frame.
 */
import type { AudioData } from '@/engines/audio-buffer';
import { decodeBitmap } from '@/engines/image-canvas';
import { fitSoundtrack, renderVideo, type RenderResult } from '@/engines/video-render';
import { canRetry, isAbortError, isToolError, ToolError } from '@/lib/errors';

import { code } from '@/lib/strings';
import {
  LEVELS_PER_SECOND,
  MAX_SECONDS,
  MOVING_WINDOW_SECONDS,
  SIZES,
  barCount,
  captionTrack,
  layoutFrame,
  levelsFromRms,
  movingBars,
  planAudiogram,
  wholeBars,
  wrapText,
  type Box,
  type Cue,
  type TextBlock,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

/** Sound decoded at the rate both sound encoders take, so it is never resampled again. */
const SOUND_RATE = 48000;

export type Clip = { audio: AudioData; seconds: number; levels: Float32Array };

/** Decodes the clip and measures its loudness for the waveform. */
export async function readClip(file: File, signal: AbortSignal): Promise<Clip> {
  const { decodeAudio, probeDuration } = await import('@/engines/audio-buffer');
  const hinted = await probeDuration(file);
  signal.throwIfAborted();
  if (hinted !== undefined && hinted > MAX_SECONDS + 0.5) {
    throw new ToolError(s.tooLong(MAX_SECONDS / 60), { detail: s.tooLongDetail });
  }
  const audio = await decodeAudio(file, { sampleRate: SOUND_RATE, signal });
  signal.throwIfAborted();
  const seconds = (audio.channels[0]?.length ?? 0) / audio.sampleRate;
  if (seconds > MAX_SECONDS + 0.5) {
    throw new ToolError(s.tooLong(MAX_SECONDS / 60), { detail: s.tooLongDetail });
  }
  const { waveformPeaks } = await import('@/engines/audio-analysis');
  const buckets = Math.max(1, Math.ceil(seconds * LEVELS_PER_SECOND));
  const levels = levelsFromRms(waveformPeaks(audio.channels, buckets).rms);
  return { audio, seconds, levels };
}

/** The cover, cropped square from its middle and drawn once at `side` pixels. */
export async function readCover(
  file: File,
  side: number,
  signal?: AbortSignal,
): Promise<HTMLCanvasElement> {
  signal?.throwIfAborted();
  let bitmap: ImageBitmap;
  try {
    bitmap = await decodeBitmap(file, { signal });
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) throw error;
    // The HEIF engine's first download, attempted offline: say so, with Try again.
    if (canRetry(error)) throw error;
    throw new ToolError(s.unreadableCover(file.name), {
      detail: isToolError(error) ? error.message : undefined,
      cause: error,
    });
  }
  try {
    signal?.throwIfAborted();
    const canvas = document.createElement('canvas');
    canvas.width = side;
    canvas.height = side;
    const context = canvas.getContext('2d');
    if (!context) throw new ToolError(s.unreadableCover(file.name));
    const crop = Math.min(bitmap.width, bitmap.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      bitmap,
      (bitmap.width - crop) / 2,
      (bitmap.height - crop) / 2,
      crop,
      crop,
      0,
      0,
      side,
      side,
    );
    return canvas;
  } finally {
    bitmap.close();
  }
}

const FONT_FAMILY = code`system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif`;
const font = (weight: number, size: number) => code`${weight} ${size}px ${FONT_FAMILY}`;

function roundedBox(context: CanvasRenderingContext2D, box: Box, radius: number) {
  context.beginPath();
  if (typeof context.roundRect === 'function') {
    context.roundRect(box.x, box.y, box.width, box.height, radius);
  } else {
    context.rect(box.x, box.y, box.width, box.height);
  }
}

export type Painter = (context: CanvasRenderingContext2D, time: number) => void;

/** A painter for these options: everything that does not change per frame is worked out once. */
export function createPainter(input: {
  clip: Clip;
  cover: HTMLCanvasElement | null;
  cues: readonly Cue[];
  options: Options;
}): Painter {
  const { clip, cover, options } = input;
  const { width, height } = SIZES[options.size];
  const layout = layoutFrame(width, height, { cover: cover !== null, time: options.showTime });
  const unit = Math.min(width, height);
  const count = barCount(layout.wave.width, unit);
  const whole = options.style === 'whole' ? wholeBars(clip.levels, count) : null;
  const caption = captionTrack(input.cues);
  const wrapped = new Map<string, string[]>();

  const writeBlock = (
    context: CanvasRenderingContext2D,
    text: string,
    block: TextBlock,
    weight: number,
    anchor: 'top' | 'bottom',
  ) => {
    if (!text.trim()) return;
    context.font = font(weight, block.size);
    const key = code`${block.size}|${weight}|${block.width}|${text}`;
    let lines = wrapped.get(key);
    if (!lines) {
      lines = wrapText(text, block.width, (t) => context.measureText(t).width, block.lines);
      wrapped.set(key, lines);
    }
    const lineHeight = block.size * 1.25;
    const x = layout.align === 'center' ? block.x + block.width / 2 : block.x;
    const first = anchor === 'top' ? block.y : block.y + block.height - lines.length * lineHeight;
    context.textAlign = layout.align;
    context.textBaseline = 'top';
    lines.forEach((line, i) => context.fillText(line, x, first + i * lineHeight));
  };

  return (context, time) => {
    const t = Math.max(0, Math.min(clip.seconds, time));
    context.globalAlpha = 1;
    context.fillStyle = options.background;
    context.fillRect(0, 0, width, height);
    if (cover && layout.cover) {
      context.save();
      roundedBox(context, layout.cover, Math.round(unit * 0.02));
      context.clip();
      context.drawImage(
        cover,
        layout.cover.x,
        layout.cover.y,
        layout.cover.width,
        layout.cover.height,
      );
      context.restore();
    }
    context.fillStyle = options.text;
    writeBlock(context, options.title, layout.title, 700, 'top');
    context.globalAlpha = 0.85;
    writeBlock(context, options.caption, layout.caption, 400, 'top');
    context.globalAlpha = 1;
    const spoken = caption(t);
    if (spoken) writeBlock(context, spoken, layout.subtitle, 600, 'bottom');

    const wave = layout.wave;
    const bars =
      whole ?? movingBars(clip.levels, LEVELS_PER_SECOND, t, MOVING_WINDOW_SECONDS, count);
    const step = wave.width / count;
    const barWidth = Math.max(2, step * 0.6);
    const played = whole ? (t / Math.max(1e-6, clip.seconds)) * count : count / 2;
    const middle = wave.y + wave.height / 2;
    context.fillStyle = options.wave;
    for (let b = 0; b < count; b += 1) {
      const level = bars[b] ?? 0;
      const tall = Math.max(barWidth, level * wave.height);
      const x = wave.x + b * step + (step - barWidth) / 2;
      context.globalAlpha = b + 0.5 <= played ? 1 : 0.35;
      roundedBox(context, { x, y: middle - tall / 2, width: barWidth, height: tall }, barWidth / 2);
      context.fill();
    }
    context.globalAlpha = 1;
    if (!whole) {
      context.fillRect(wave.x + wave.width / 2 - 1, wave.y, 2, wave.height);
    } else {
      const x = wave.x + (t / Math.max(1e-6, clip.seconds)) * wave.width;
      context.fillRect(Math.round(x) - 1, wave.y, 2, wave.height);
    }
    if (layout.time) {
      context.fillStyle = options.text;
      context.globalAlpha = 0.8;
      writeBlock(context, s.clock(t, clip.seconds), layout.time, 500, 'top');
      context.globalAlpha = 1;
    }
  };
}

export type AudiogramContext = {
  signal: AbortSignal;
  onStage: (stage: 'encode' | 'record', seconds: number) => void;
  onProgress: (fraction: number) => void;
};

/** Makes the video: every frame painted, the clip as its sound track, ending together. */
export async function makeAudiogram(
  input: { clip: Clip; coverFile: File | null; cues: readonly Cue[]; options: Options },
  context: AudiogramContext,
): Promise<RenderResult> {
  const { clip, options } = input;
  const plan = planAudiogram(clip.seconds, options);
  const layout = layoutFrame(plan.width, plan.height, {
    cover: input.coverFile !== null,
    time: options.showTime,
  });
  const cover =
    input.coverFile && layout.cover
      ? await readCover(input.coverFile, layout.cover.width, context.signal)
      : null;
  try {
    context.signal.throwIfAborted();
    const paint = createPainter({ clip, cover, cues: input.cues, options });
    const seconds = plan.frames / plan.frameRate;
    return await renderVideo({
      width: plan.width,
      height: plan.height,
      frameRate: plan.frameRate,
      seconds,
      sound: fitSoundtrack(clip.audio, seconds, { mode: 'once', fadeOut: 0 }),
      container: options.format,
      quality: options.quality,
      maxSeconds: MAX_SECONDS + 1,
      signal: context.signal,
      onProgress: context.onProgress,
      onStart: ({ method, seconds: length }) => context.onStage(method, length),
      draw: (frame, time) => paint(frame, time),
    });
  } finally {
    if (cover) {
      cover.width = 0;
      cover.height = 0;
    }
  }
}
