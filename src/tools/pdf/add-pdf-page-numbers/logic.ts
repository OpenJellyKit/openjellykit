import { openPdf, parsePageRanges, pdfFileName, savePdf } from '@/engines/pdf-pages';
import {
  mmToPt,
  parseHexColor,
  stampPages,
  type Stamp,
  type TextRasterizer,
} from '@/engines/pdf-stamp';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

const ROMAN: [number, string][] = [
  [1000, 'm'],
  [900, 'cm'],
  [500, 'd'],
  [400, 'cd'],
  [100, 'c'],
  [90, 'xc'],
  [50, 'l'],
  [40, 'xl'],
  [10, 'x'],
  [9, 'ix'],
  [5, 'v'],
  [4, 'iv'],
  [1, 'i'],
];

/** A page number in the chosen numerals. Roman numerals cover 1 to 3999. */
export function formatNumber(value: number, style: Options['style']): string {
  if (style === 'arabic') return String(value);
  if (!(Number.isInteger(value) && value >= 1 && value <= 3999)) {
    throw new ToolError(s.romanRange, { detail: s.romanRangeDetail });
  }
  let rest = value;
  let out = '';
  for (const [amount, letters] of ROMAN) {
    while (rest >= amount) {
      out += letters;
      rest -= amount;
    }
  }
  return style === 'roman-upper' ? out.toUpperCase() : out;
}

const TOKEN = /\{([^{}]*)\}/g;

/**
 * Fills {n} and {total} in a format. Spaces inside the braces and letter case
 * are forgiven; any other {word} is refused rather than printed by mistake.
 */
export function fillTemplate(template: string, page: string, total: string): string {
  if (template.trim() === '') throw new ToolError(s.emptyTemplate, { detail: s.formatExample });
  let hasNumber = false;
  const text = template.replace(TOKEN, (token, name: string) => {
    const key = name.trim().toLowerCase();
    if (key === 'n') {
      hasNumber = true;
      return page;
    }
    if (key === 'total') return total;
    throw new ToolError(s.unknownToken(token), { detail: s.knownTokens });
  });
  if (!hasNumber) throw new ToolError(s.needsNumber, { detail: s.formatExample });
  return text;
}

/** The zero-based pages to number, in page order, each once. */
export function pagesToNumber(options: Options, pageCount: number): number[] {
  if (options.select === 'skip-first') {
    if (pageCount < 2) throw new ToolError(s.onlyOnePage);
    return Array.from({ length: pageCount - 1 }, (_, at) => at + 1);
  }
  const spec = options.select === 'list' ? options.pages : 'all';
  return [
    ...new Set(parsePageRanges(spec, pageCount, { allowDuplicates: true, allowDescending: true })),
  ].sort((a, b) => a - b);
}

/**
 * One stamp per chosen page. Numbers count up across the chosen pages only,
 * from the first number; {total} is the last number used, so a document whose
 * cover is skipped reads "Page 1 of 9" to "Page 9 of 9".
 */
export function planStamps(options: Options, pageCount: number): Stamp[] {
  const { start } = options;
  if (!(Number.isInteger(start) && start >= 0 && start <= 99_999)) {
    throw new ToolError(s.badStart);
  }
  const pages = pagesToNumber(options, pageCount);
  const total = formatNumber(start + pages.length - 1, options.style);
  const color = parseHexColor(options.color);
  return pages.map((index, at) => ({
    index,
    text: fillTemplate(options.template, formatNumber(start + at, options.style), total),
    position: options.position,
    margin: mmToPt(options.margin),
    size: options.size,
    font: options.font,
    color,
  }));
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}

/** Stamps page numbers on a PDF and returns the new file. */
export async function addPageNumbers(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: Options,
  hooks: {
    rasterize?: TextRasterizer;
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; numbered: number; imageRuns: number }> {
  const document = await openPdf(data);
  hooks.signal?.throwIfAborted();
  const stamps = planStamps(options, document.getPageCount());
  const result = await stampPages(document, stamps, hooks);
  hooks.signal?.throwIfAborted();
  return {
    name: pdfFileName(fileName, s.suffix),
    data: await savePdf(document),
    numbered: result.pages,
    imageRuns: result.imageRuns,
  };
}
