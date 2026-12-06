import {
  audioBitrate,
  estimateBytes,
  frameCount,
  videoBitrate,
  type Quality,
} from '@/engines/video-render';
import { ToolError } from '@/lib/errors';
import { extensionOf } from '@/lib/files';
import { formatBytes, formatDuration, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** The longest slideshow made here: every frame is encoded in the browser and held in memory. */
export const MAX_SECONDS = 10 * 60;
export const MAX_IMAGES = 200;
/** The music fades out over this long where the slideshow cuts it. */
export const FADE_OUT_SECONDS = 2;
/**
 * The longest music file taken. It is decoded whole before it is cut to the slideshow, so a long
 * mix would fill a phone's memory; this is checked before decoding where the browser tells the
 * length, and after it where it does not.
 */
export const MAX_MUSIC_SECONDS = 15 * 60;

/** Refuses music longer than `MAX_MUSIC_SECONDS`, in the person's words. Unknown lengths pass. */
export function checkMusicLength(seconds: number | undefined): void {
  if (seconds !== undefined && seconds > MAX_MUSIC_SECONDS + 0.5) {
    throw new ToolError(s.musicTooLong(MAX_MUSIC_SECONDS / 60), { detail: s.musicTooLongDetail });
  }
}

export const SIZES: Record<Options['size'], { width: number; height: number }> = {
  'landscape-1080': { width: 1920, height: 1080 },
  'landscape-720': { width: 1280, height: 720 },
  'portrait-1080': { width: 1080, height: 1920 },
  'square-1080': { width: 1080, height: 1080 },
};

const AUDIO_EXTENSIONS = new Set([
  'mp3',
  'm4a',
  'aac',
  'wav',
  'wave',
  'ogg',
  'oga',
  'opus',
  'flac',
  'weba',
  'aif',
  'aiff',
  'caf',
]);

/** Whether a dropped file is the music rather than a picture (by type, else by extension). */
export function isAudioFile(file: { name: string; type: string }): boolean {
  if (file.type.startsWith('audio/')) return true;
  if (file.type.startsWith('image/')) return false;
  return AUDIO_EXTENSIONS.has(extensionOf(file.name));
}

/**
 * Splits dropped files into pictures (in the order given) and one music file: the last audio
 * file dropped, since a slideshow has one sound track. `replaced` is true when several came.
 */
export function splitInputs<T extends { name: string; type: string }>(
  files: readonly T[],
): { images: T[]; music: T | null; extraMusic: boolean } {
  const images: T[] = [];
  const audio: T[] = [];
  for (const file of files) (isAudioFile(file) ? audio : images).push(file);
  return { images, music: audio.at(-1) ?? null, extraMusic: audio.length > 1 };
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** Sorted by file name as people read numbers: "photo 2" before "photo 10". Stable. */
export function sortByName<T>(items: readonly T[], nameOf: (item: T) => string): T[] {
  return items
    .map((item, index) => ({ item, index, name: nameOf(item) }))
    .sort((a, b) => collator.compare(a.name, b.name) || a.index - b.index)
    .map(({ item }) => item);
}

/** The list with the item at `from` moved to `to` (both clamped to the list). */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const list = [...items];
  if (from < 0 || from >= list.length) return list;
  const target = Math.max(0, Math.min(list.length - 1, to));
  const [moved] = list.splice(from, 1);
  list.splice(target, 0, moved as T);
  return list;
}

/** How long a transition lasts: none for a cut, and never more than half an image's time. */
export function transitionLength(
  options: Pick<Options, 'transition' | 'seconds' | 'transitionSeconds'>,
): number {
  if (options.transition === 'none') return 0;
  return Math.max(0, Math.min(options.transitionSeconds, options.seconds / 2));
}

export type Layer = { index: number; alpha: number; x: number };

const ease = (p: number) => p * p * (3 - 2 * p);

/**
 * What a frame at `time` shows: the pictures, bottom first, each with its opacity and its
 * horizontal offset in pixels, over a background-coloured frame. Each image holds the screen for
 * its seconds; a transition takes the last part of an image's time, so the length stays
 * images × seconds. The last image has nothing to change into.
 */
export function layersAt(
  time: number,
  count: number,
  options: Pick<Options, 'transition' | 'seconds' | 'transitionSeconds'>,
  width: number,
): Layer[] {
  if (count <= 0) return [];
  const seconds = options.seconds;
  const index = Math.max(0, Math.min(count - 1, Math.floor(time / seconds + 1e-9)));
  const local = time - index * seconds;
  const length = transitionLength(options);
  const start = seconds - length;
  if (index >= count - 1 || length <= 0 || local <= start) return [{ index, alpha: 1, x: 0 }];
  const p = Math.min(1, (local - start) / length);
  const next = index + 1;
  switch (options.transition) {
    case 'fade':
      return [
        { index, alpha: 1, x: 0 },
        { index: next, alpha: p, x: 0 },
      ];
    case 'dip':
      return p < 0.5
        ? [{ index, alpha: 1 - 2 * p, x: 0 }]
        : [{ index: next, alpha: 2 * p - 1, x: 0 }];
    case 'slide': {
      const shift = Math.round(ease(p) * width);
      return [
        { index, alpha: 1, x: -shift },
        { index: next, alpha: 1, x: width - shift },
      ];
    }
    default:
      return [{ index, alpha: 1, x: 0 }];
  }
}

/** The images a frame at `time` needs, and the next one to have ready. */
export function neededAt(
  time: number,
  count: number,
  options: Pick<Options, 'transition' | 'seconds' | 'transitionSeconds'>,
): number[] {
  const shown = layersAt(time, count, options, 1).map((layer) => layer.index);
  const current = Math.max(0, Math.min(count - 1, Math.floor(time / options.seconds + 1e-9)));
  const upcoming = current + 1 < count ? [current + 1] : [];
  return [...new Set([...shown, current, ...upcoming])];
}

export type Placement = {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
};

/**
 * Where a picture of `sw` × `sh` goes in a frame of `dw` × `dh`: the whole picture, centred and
 * as large as fits (`contain`), or the frame filled and the picture's middle kept (`cover`).
 */
export function placeImage(
  sw: number,
  sh: number,
  dw: number,
  dh: number,
  fit: Options['fit'],
): Placement {
  if (sw <= 0 || sh <= 0) return { sx: 0, sy: 0, sw: 0, sh: 0, dx: 0, dy: 0, dw: 0, dh: 0 };
  if (fit === 'cover') {
    const scale = Math.max(dw / sw, dh / sh);
    const cw = dw / scale;
    const ch = dh / scale;
    return { sx: (sw - cw) / 2, sy: (sh - ch) / 2, sw: cw, sh: ch, dx: 0, dy: 0, dw, dh };
  }
  const scale = Math.min(dw / sw, dh / sh);
  const w = sw * scale;
  const h = sh * scale;
  return { sx: 0, sy: 0, sw, sh, dx: (dw - w) / 2, dy: (dh - h) / 2, dw: w, dh: h };
}

export type SlideshowPlan = {
  width: number;
  height: number;
  frameRate: number;
  seconds: number;
  frames: number;
  transitionSeconds: number;
  estimatedBytes: number;
};

/**
 * The slideshow's shape for `count` images: length, frames and the largest likely size. Throws
 * the person's words for no images and for a slideshow longer than `MAX_SECONDS`.
 */
export function planSlideshow(count: number, options: Options, withMusic: boolean): SlideshowPlan {
  if (count <= 0) throw new ToolError(s.noImages);
  if (count > MAX_IMAGES) throw new ToolError(s.tooManyImages(MAX_IMAGES));
  const seconds = count * options.seconds;
  if (seconds > MAX_SECONDS + 1e-9) throw new ToolError(s.tooLong(MAX_SECONDS / 60));
  const { width, height } = SIZES[options.size];
  const frameRate = Number(options.frameRate);
  const video = videoBitrate(width, height, frameRate, options.quality as Quality);
  return {
    width,
    height,
    frameRate,
    seconds,
    frames: frameCount(seconds, frameRate),
    transitionSeconds: transitionLength(options),
    estimatedBytes: estimateBytes({
      seconds,
      videoBitrate: video,
      audioBitrate: withMusic ? audioBitrate(2) : 0,
    }),
  };
}

/** The saved file's name. */
export function outputName(extension: string): string {
  return code`slideshow.${extension}`;
}

/** The figures shown before anything is made. */
export function describePlan(plan: SlideshowPlan): Readout {
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.length, value: formatDuration(plan.seconds) },
          { label: s.frames, value: formatNumber(plan.frames) },
          { label: s.largest, value: formatBytes(plan.estimatedBytes), hint: s.largestHint },
        ],
      },
    ],
  };
}
