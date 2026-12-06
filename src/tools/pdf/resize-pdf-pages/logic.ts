import {
  checkLength,
  checkPageSize,
  displayedSize,
  fitInside,
  readGeometry,
  reshapePage,
  toPoints,
  type Box,
  type PageGeometry,
  type Size,
  type Transform,
} from '@/engines/pdf-page-geometry';
import { openPdf, pdfFileName, savePdf } from '@/engines/pdf-pages';
import type { Options } from './options';
import { s } from './strings';

const mm = (value: number) => toPoints(value, 'mm');

/** Paper sizes in points, portrait. Letter and Legal are exact inch sizes. */
export const PAPER: Record<Exclude<Options['size'], 'custom'>, Size> = {
  a3: { width: mm(297), height: mm(420) },
  a4: { width: mm(210), height: mm(297) },
  a5: { width: mm(148), height: mm(210) },
  letter: { width: 612, height: 792 },
  legal: { width: 612, height: 1008 },
};

/** The chosen paper in points, as given (custom sizes keep the width and height typed). */
export function paperSize(options: Options): Size {
  if (options.size !== 'custom') return { ...PAPER[options.size] };
  const size = {
    width: toPoints(checkLength(options.width, s.width), options.unit),
    height: toPoints(checkLength(options.height, s.height), options.unit),
  };
  checkPageSize(size);
  return size;
}

/** The paper turned to the orientation wanted for a page shown at `shown` size. */
export function orientPaper(paper: Size, shown: Size, orientation: Options['orientation']): Size {
  const short = Math.min(paper.width, paper.height);
  const long = Math.max(paper.width, paper.height);
  const landscape =
    orientation === 'match' ? shown.width > shown.height : orientation === 'landscape';
  return landscape ? { width: long, height: short } : { width: short, height: long };
}

export type PagePlan = { box: Box; clip: Box; transform: Transform };

/**
 * Where one page's visible area goes on the new paper. Worked out as the page
 * is shown (after its rotation), then turned back into the page's own space,
 * so the rotation entry can stay as it is.
 */
export function planPage(
  geometry: PageGeometry,
  paper: Size,
  options: Pick<Options, 'orientation' | 'enlarge'>,
): PagePlan {
  const { visible, rotation } = geometry;
  const shown = displayedSize(visible, rotation);
  const target = displayedSize(orientPaper(paper, shown, options.orientation), rotation);
  const placement = fitInside(visible, target, { enlarge: options.enlarge });
  return {
    box: { x: 0, y: 0, width: target.width, height: target.height },
    clip: visible,
    transform: {
      scale: placement.scale,
      dx: placement.x - placement.scale * visible.x,
      dy: placement.y - placement.scale * visible.y,
    },
  };
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}

/**
 * Puts every page on the chosen paper, scaled to fit and centred. The page
 * content is not re-rendered: it is wrapped in a transform, so text stays
 * selectable and images keep their resolution.
 */
export async function resizePdf(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: Options,
  hooks: { signal?: AbortSignal } = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; pages: number }> {
  const paper = paperSize(options);
  const document = await openPdf(data);
  hooks.signal?.throwIfAborted();
  const pages = document.getPages();
  for (const page of pages) {
    hooks.signal?.throwIfAborted();
    await reshapePage(page, planPage(readGeometry(page), paper, options));
  }
  return {
    name: pdfFileName(fileName, s.suffix),
    data: await savePdf(document),
    pages: pages.length,
  };
}
