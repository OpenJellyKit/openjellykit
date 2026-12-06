import { openPdf, parsePageRanges, pdfFileName, savePdf } from '@/engines/pdf-pages';
import {
  cleanStampText,
  mmToPoints,
  stampPages,
  type Rasterizer,
  type Stamp,
} from '@/engines/pdf-text-overlay';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** The zero-based pages to watermark, in page order. */
export function pagesToStamp(options: Options, pageCount: number): number[] {
  const spec = options.select === 'list' ? options.pages : options.select;
  return [
    ...new Set(parsePageRanges(spec, pageCount, { allowDuplicates: true, allowDescending: true })),
  ].sort((a, b) => a - b);
}

/** The stamp the options describe, the same for every page. */
export function watermarkStamp(options: Options): Stamp {
  const text = cleanStampText(options.text);
  if (!text) throw new ToolError(s.noText);
  const tiled = options.layout === 'tiled';
  return {
    text,
    anchor: options.position,
    margin: tiled ? 0 : mmToPoints(options.margin),
    fontSize: options.fontSize,
    color: options.color,
    bold: options.bold,
    opacity: Math.min(100, Math.max(0, options.opacity)) / 100,
    angle: options.angle,
    ...(tiled ? { tile: { gap: mmToPoints(options.gap) } } : { fit: true }),
  };
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}

export type Hooks = {
  signal?: AbortSignal;
  rasterize?: Rasterizer;
  onProgress?: (done: number, total: number) => void;
};

/** Draws the watermark over the chosen pages and returns the new file. */
export async function watermarkPdf(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: Options,
  hooks: Hooks = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; stamped: number }> {
  const stamp = watermarkStamp(options);
  const document = await openPdf(data);
  hooks.signal?.throwIfAborted();
  const indices = pagesToStamp(options, document.getPageCount());
  const report = await stampPages(document, indices, () => [stamp], {
    signal: hooks.signal,
    rasterize: hooks.rasterize,
    onProgress: hooks.onProgress,
  });
  hooks.signal?.throwIfAborted();
  return {
    name: pdfFileName(fileName, s.suffix),
    data: await savePdf(document),
    stamped: report.pages,
  };
}
