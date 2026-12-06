import {
  ENCODE_INFO,
  ENCODE_TYPES,
  FORMAT_LABEL,
  type ConvertOptions,
  type EncodeType,
  sniffBlob,
  type SniffResult,
} from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { replaceExtension } from '@/lib/files';
import { formatBytes, formatNumber } from '@/lib/format';
import type { StillGifReport } from './gif';
import { fields, type Options } from './options';
import { s } from './strings';

export type Format = Options['format'];
/** The formats the browser's canvas writes; GIF is written by this tool's own encoder. */
export type CanvasFormat = Exclude<Format, 'gif'>;

export const TYPE_OF: Readonly<Record<CanvasFormat, EncodeType>> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
};

/** Maps every format choice to its canvas MIME type, or null for GIF (written by our encoder). */
export const FORMAT_TYPE: Readonly<Record<Format, EncodeType | null>> = {
  ...TYPE_OF,
  gif: null,
};

/** What to hand the canvas engine for these options. The background only matters for JPEG. */
export function conversionOptions(
  options: Pick<Options, 'quality' | 'background'> & { format: CanvasFormat },
): ConvertOptions {
  const type = TYPE_OF[options.format];
  return {
    type,
    quality: options.quality,
    background: ENCODE_INFO[type].alpha ? undefined : options.background,
  };
}

/** "holiday.HEIC" as JPEG -> "holiday.jpg". A nameless file is called "image". */
export function outputFileName(inputName: string, format: Format): string {
  const extension = format === 'gif' ? 'gif' : ENCODE_INFO[TYPE_OF[format]].extension;
  return replaceExtension(inputName.trim() || 'image', extension);
}

function joinLabels(labels: readonly string[]): string {
  if (labels.length <= 1) return labels[0] ?? '';
  return s.and(labels.slice(0, -1).join(', '), labels[labels.length - 1] as string);
}

/** "JPEG", "JPEG and PNG", "JPEG, PNG and WebP". */
export function listFormats(types: readonly EncodeType[]): string {
  return joinLabels(types.map((type) => ENCODE_INFO[type].label));
}

/** Everything this tool can save in this browser: the canvas formats it writes, then GIF. */
export function listWritable(supported: readonly EncodeType[]): string {
  return joinLabels([...supported.map((type) => ENCODE_INFO[type].label), s.gif]);
}

/** The formats this tool offers that the browser cannot write, in the tool's order. */
export function unwritable(supported: readonly EncodeType[]): EncodeType[] {
  return ENCODE_TYPES.filter((type) => !supported.includes(type));
}

/** The format a page starts on: the preset's, when it names a known one, or the default. */
export function startingFormat(preset: unknown): Format {
  const known = fields.format.options.some((option) => option.value === preset);
  return known ? (preset as Format) : fields.format.default;
}

/**
 * The options as this browser can use them: a format it cannot write stays in the menu, marked
 * and disabled, so nobody has to choose it to find out. Before the browser has been asked
 * (`supported` null), the options are as declared.
 */
export function fieldsFor(supported: readonly EncodeType[] | null): typeof fields {
  if (!supported) return fields;
  return {
    ...fields,
    format: {
      ...fields.format,
      options: fields.format.options.map((option) =>
        option.value === 'gif' || supported.includes(TYPE_OF[option.value])
          ? option
          : { ...option, label: s.notInThisBrowser(option.label), disabled: true },
      ),
    },
  };
}

/** Throws before any decoding when the chosen output cannot be written here. */
export function assertWritable(format: Format, supported: readonly EncodeType[]): void {
  // GIF is encoded here, not by the browser, so every browser writes it.
  if (format === 'gif') return;
  const type = TYPE_OF[format];
  if (supported.includes(type)) return;
  throw new ToolError(s.cannotSave(ENCODE_INFO[type].label), {
    detail: s.cannotSaveDetail(listFormats(supported)),
  });
}

/** The line shown beside a queued file: format, size, and a warning for animation. */
export function describeSource(
  sniffed: SniffResult | null,
  decoded?: { width: number; height: number },
) {
  if (!sniffed) return s.unknownFormat;
  const label = FORMAT_LABEL[sniffed.format];
  const width = decoded?.width ?? sniffed.width;
  const height = decoded?.height ?? sniffed.height;
  if (width === undefined || height === undefined) {
    return sniffed.animated ? s.describeAnimatedUnsized(label) : s.describeUnsized(label);
  }
  return sniffed.animated
    ? s.describeAnimated(width, height, label)
    : s.describe(width, height, label);
}

/**
 * What someone should know about one GIF they just made: partial transparency flattened to
 * clear or solid, colours merged to fit the palette, and a result larger than its source.
 */
export function gifNotes(
  name: string,
  report: StillGifReport,
  sourceBytes: number,
  gifBytes: number,
): string[] {
  const notes: string[] = [];
  if (report.partialPixels > 0) {
    notes.push(s.notePartial(name, report.partialPixels));
  }
  if (report.reduced) {
    notes.push(s.noteColors(name, formatNumber(report.sourceColors, 0), report.paletteColors));
  }
  if (gifBytes > sourceBytes) {
    notes.push(s.noteLarger(name, formatBytes(sourceBytes), formatBytes(gifBytes)));
  }
  return notes;
}

/**
 * Refuses a picture too large for GIF output from the size in its header, so a photo past the
 * limit is turned away before its pixels are decoded. Pictures whose header gives no size are
 * checked again after decoding.
 */
export async function checkGifSource(file: Blob): Promise<void> {
  // gif.ts carries the GIF encoder: loaded when a GIF is asked for, not with the page.
  const [{ checkGifSize }, sniffed] = await Promise.all([import('./gif'), sniffBlob(file)]);
  if (sniffed?.width !== undefined && sniffed.height !== undefined) {
    checkGifSize(sniffed.width, sniffed.height);
  }
}
