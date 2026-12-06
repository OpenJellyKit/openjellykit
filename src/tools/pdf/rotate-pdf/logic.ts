import {
  openPdf,
  parsePageRanges,
  pdfFileName,
  rotatePages,
  savePdf,
  type Rotation,
} from '@/engines/pdf-pages';
import type { Options } from './options';
import { s } from './strings';

const TURNS: Record<Options['angle'], Rotation> = { '90': 90, '180': 180, '270': 270 };

/** The zero-based pages to turn. Each is turned once, however often it is listed. */
export function pagesToRotate(options: Options, pageCount: number): number[] {
  const spec = options.select === 'list' ? options.pages : options.select;
  return [
    ...new Set(parsePageRanges(spec, pageCount, { allowDuplicates: true, allowDescending: true })),
  ].sort((a, b) => a - b);
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}

/**
 * Turns the chosen pages clockwise on top of their current rotation. Only each
 * page's rotation entry changes, and the rest of the file (bookmarks, forms,
 * attachments) is saved as it was.
 */
export async function rotatePdf(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: Options,
  hooks: { signal?: AbortSignal } = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; rotated: number }> {
  const document = await openPdf(data);
  hooks.signal?.throwIfAborted();
  const indices = pagesToRotate(options, document.getPageCount());
  await rotatePages(document, indices, TURNS[options.angle]);
  hooks.signal?.throwIfAborted();
  return {
    name: pdfFileName(fileName, s.suffix),
    data: await savePdf(document),
    rotated: indices.length,
  };
}
