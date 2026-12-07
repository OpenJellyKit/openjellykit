import type { EncodeType } from '@/engines/image-canvas';
import { abortError, throwIfAborted, ToolError } from '@/lib/errors';
import { baseName, MAX_CANVAS_AREA, MAX_CANVAS_SIDE, uniqueNames } from '@/lib/files';
import { formatNumber } from '@/lib/format';
import type { Options } from './options';
import { s } from './strings';

export type Size = { width: number; height: number };
export type SaveFormat = { mime: string; extension: string };
export type PipelineOptions = Omit<Options, 'name'>;

function checked(size: Size): Size {
  const width = Math.max(1, Math.round(size.width));
  const height = Math.max(1, Math.round(size.height));
  if (width > MAX_CANVAS_SIDE || height > MAX_CANVAS_SIDE || width * height > MAX_CANVAS_AREA) {
    throw new ToolError(s.tooLarge(width, height), {
      detail: s.tooLargeDetail(
        formatNumber(MAX_CANVAS_SIDE, 0),
        formatNumber(Math.floor(MAX_CANVAS_AREA / 1e6), 0),
      ),
    });
  }
  return { width, height };
}

/**
 * Throws for options that no image could be processed with, so that a batch
 * fails at once rather than on its first file.
 */
export function checkOptions(options: PipelineOptions): void {
  if (options.resize === 'fit' && !(options.width > 0) && !(options.height > 0)) {
    throw new ToolError(s.enterSize);
  }
  if (options.resize === 'longest' && !(options.longest > 0)) throw new ToolError(s.enterLongest);
  if (options.resize === 'percent' && !(options.percent > 0)) throw new ToolError(s.enterPercent);
}

/** The size an image of `source` dimensions comes out at. */
export function targetSize(source: Size, options: PipelineOptions): Size {
  if (!(source.width > 0 && source.height > 0)) throw new ToolError(s.noPixels);
  checkOptions(options);
  let factor = 1;
  switch (options.resize) {
    case 'none':
      return checked(source);
    case 'percent':
      return checked({
        width: (source.width * options.percent) / 100,
        height: (source.height * options.percent) / 100,
      });
    case 'fit': {
      const byWidth = options.width > 0 ? options.width / source.width : Infinity;
      const byHeight = options.height > 0 ? options.height / source.height : Infinity;
      factor = Math.min(byWidth, byHeight);
      break;
    }
    case 'longest':
      factor = options.longest / Math.max(source.width, source.height);
      break;
  }
  if (!options.upscale) factor = Math.min(1, factor);
  return checked({ width: source.width * factor, height: source.height * factor });
}

const SAVEABLE: Record<string, SaveFormat> = {
  'image/jpeg': { mime: 'image/jpeg', extension: 'jpg' },
  'image/png': { mime: 'image/png', extension: 'png' },
  'image/webp': { mime: 'image/webp', extension: 'webp' },
};
// Camera formats hold photographs with no transparency, which JPEG suits far better than PNG.
const PHOTO_ONLY = new Set(['image/heic', 'image/heif']);

/**
 * What to save an image as. "Same" keeps JPEG, PNG and WebP where this browser
 * writes them (`writable`); a WebP it cannot write becomes JPEG, or PNG when
 * `transparent()` says the picture has transparency. A format no browser can
 * write becomes JPEG for camera photos and PNG for the rest, which keeps any
 * transparency.
 */
export function outputFormat(
  inputType: string,
  format: Options['format'],
  writable: readonly string[] = Object.keys(SAVEABLE),
  transparent: () => boolean = () => true,
): SaveFormat {
  const type = inputType.toLowerCase();
  if (format !== 'same') return SAVEABLE[`image/${format}`] as SaveFormat;
  const kept = SAVEABLE[type];
  // A format this browser cannot write (Safari and WebP): JPEG, or PNG to keep transparency.
  if (kept && !writable.includes(kept.mime)) {
    return SAVEABLE[transparent() ? 'image/png' : 'image/jpeg'] as SaveFormat;
  }
  return (
    kept ??
    (PHOTO_ONLY.has(type)
      ? (SAVEABLE['image/jpeg'] as SaveFormat)
      : (SAVEABLE['image/png'] as SaveFormat))
  );
}

/** The format each choice writes ("Same as original" is not one), for narrowing the choice. */
export const TYPE_OF: Readonly<Record<Options['format'], EncodeType | null>> = {
  same: null,
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

/** JPEG stays the starting choice. */
export const PREFERRED: readonly Options['format'][] = ['jpeg'];

/** The canvas encoder's quality argument (0 to 1), or undefined for PNG. */
export function encoderQuality(mime: string, quality: number): number | undefined {
  if (mime === 'image/png') return undefined;
  return Math.min(100, Math.max(1, Math.round(quality))) / 100;
}

/** "Holiday.HEIC" saved as JPEG -> "Holiday.jpg" */
export function outputName(inputName: string, extension: string): string {
  const leaf = inputName.split(/[\\/]/).pop() ?? '';
  return `${baseName(leaf).trim() || 'image'}.${extension}`;
}

/** Turns whatever was typed into a safe archive name ending in .zip. */
export function archiveName(input: string): string {
  const cleaned = input
    .trim()
    .replace(/\.zip$/i, '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '')
    .slice(0, 120);
  return `${cleaned || 'processed-images'}.zip`;
}

export type ZipItem = { name: string; data: Uint8Array };

/**
 * Packs the results without compressing them again: JPEG, PNG and WebP are
 * compressed already, and deflating them costs time for almost nothing.
 * Clashing names are numbered, never overwritten.
 */
export async function zipOutputs(
  items: readonly ZipItem[],
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!items.length) throw new ToolError(s.noImages);
  throwIfAborted(signal);
  const { zip } = await import('fflate');
  throwIfAborted(signal);
  // fflate copies its input into ordinary objects, where the key "__proto__"
  // replaces the prototype instead of adding an entry, so that name is changed.
  const names = uniqueNames(
    items.map((item) => (item.name === '__proto__' ? '__proto__ (renamed)' : item.name)),
  );
  const files: Record<string, [Uint8Array, { level: 0 }]> = {};
  items.forEach((item, index) => {
    files[names[index] ?? item.name] = [item.data, { level: 0 }];
  });

  return await new Promise((resolve, reject) => {
    let settled = false;
    let stop: (() => void) | null = null;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      stop?.();
      reject(abortError());
    };
    stop = zip(files, (error, data) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      if (error) reject(new ToolError(s.zipFailed, { detail: error.message, cause: error }));
      else resolve(data as Uint8Array<ArrayBuffer>);
    });
    if (!settled) {
      if (signal?.aborted) onAbort();
      else signal?.addEventListener('abort', onAbort, { once: true });
    }
  });
}

/**
 * Runs `work` over `count` items with at most `lanes` running at once, in
 * order of index, and returns the results in input order. The first failure
 * stops the rest from starting and is rethrown.
 */
export async function runPool<T>(
  count: number,
  lanes: number,
  work: (index: number, lane: number) => Promise<T>,
  signal?: AbortSignal,
): Promise<T[]> {
  const results = new Array<T>(count);
  let next = 0;
  let failed = false;
  async function lane(id: number) {
    while (!failed && next < count) {
      throwIfAborted(signal);
      const index = next++;
      try {
        results[index] = await work(index, id);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  }
  const width = Math.max(1, Math.min(lanes, count));
  await Promise.all(Array.from({ length: width }, (_, id) => lane(id)));
  return results;
}
