import {
  displayedSize,
  insetBox,
  readGeometry,
  setCropBox,
  unrotateSides,
  type Box,
  type PageGeometry,
} from '@/engines/pdf-page-geometry';
import { copyPages, openPdf, pdfFileName, savePdf } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type Half = 'left' | 'right';

/** One page of the result: which source page, and which half of it (or all of it). */
export type PlannedPage = { index: number; half: Half | null };

/** True when the page, as a reader shows it, is wider than it is tall. */
export function isWide(geometry: PageGeometry): boolean {
  const shown = displayedSize(geometry.visible, geometry.rotation);
  return shown.width > shown.height;
}

/**
 * The order of the result's pages: each spread becomes its two halves, left
 * then right (or right then left), and any other page stays whole.
 */
export function planPages(geometries: readonly PageGeometry[], options: Options): PlannedPage[] {
  if (!(options.cut >= 10 && options.cut <= 90)) throw new ToolError(s.cutRange);
  const halves: Half[] = options.order === 'rtl' ? ['right', 'left'] : ['left', 'right'];
  const plan: PlannedPage[] = [];
  let split = 0;
  for (const [index, geometry] of geometries.entries()) {
    if (options.which === 'all' || isWide(geometry)) {
      split += 1;
      for (const half of halves) plan.push({ index, half });
    } else plan.push({ index, half: null });
  }
  if (split === 0) throw new ToolError(s.nothingWide, { detail: s.nothingWideDetail });
  return plan;
}

/**
 * The visible area of one half of a page, in the page's own coordinates. Left
 * and right are as a reader shows the page, so a page stored turned is cut
 * along the edge that is vertical on screen. `cut` is the percentage of the
 * shown width where the fold is.
 */
export function halfBox(geometry: PageGeometry, half: Half, cut: number): Box {
  const shownWidth = displayedSize(geometry.visible, geometry.rotation).width;
  const fold = (shownWidth * cut) / 100;
  const shown =
    half === 'left'
      ? { top: 0, right: shownWidth - fold, bottom: 0, left: 0 }
      : { top: 0, right: 0, bottom: 0, left: fold };
  const box = insetBox(geometry.visible, unrotateSides(shown, geometry.rotation));
  // A cut between 10% and 90% always leaves both halves with area.
  if (!box) throw new RangeError('A half page has no area.');
  return box;
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}

/**
 * Cuts each two-page spread into its left and right pages by setting crop
 * boxes on two copies of the page. Nothing is re-rendered: both copies share
 * the original content, and each shows only its half.
 */
export async function splitSpreads(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: Options,
  hooks: { signal?: AbortSignal } = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; pages: number; spreads: number }> {
  const source = await openPdf(data);
  hooks.signal?.throwIfAborted();
  const plan = planPages(source.getPages().map(readGeometry), options);
  const result = await copyPages(
    source,
    plan.map((entry) => entry.index),
    { signal: hooks.signal },
  );
  const pages = result.getPages();
  for (const [at, entry] of plan.entries()) {
    const page = pages[at];
    if (!page || !entry.half) continue;
    hooks.signal?.throwIfAborted();
    await setCropBox(page, halfBox(readGeometry(page), entry.half, options.cut));
  }
  return {
    name: pdfFileName(fileName, s.suffix),
    data: await savePdf(result),
    pages: pages.length,
    spreads: plan.filter((entry) => entry.half === 'left').length,
  };
}
