import { MAX_PNG_PIXELS, mmToPoints, paperPoints, type ImageBlock } from '@/engines/pdf-compose';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import type { Options } from './options';
import { s } from './strings';

/** A rectangle in PDF points, from the bottom-left corner of the page. */
export type Box = { x: number; y: number; width: number; height: number };

export type Placement = Box & {
  /** Index of the image in the input order. */
  image: number;
  /** When set, the image is trimmed to this box (fill). */
  clip?: Box;
};

export type PagePlan = { width: number; height: number; items: Placement[] };

/** Largest page side PDF readers accept: 200 inches. */
export const MAX_PAGE_SIDE = 14_400;
/** Images at their pixel size are placed at 96 per inch. */
const POINTS_PER_PIXEL = 0.75;

/** Width and height as the image is seen: EXIF orientations 5 to 8 turn it on its side. */
export function uprightSize(image: Pick<ImageBlock, 'pixelWidth' | 'pixelHeight' | 'orientation'>) {
  const turned = (image.orientation ?? 1) >= 5;
  return turned
    ? { width: image.pixelHeight, height: image.pixelWidth }
    : { width: image.pixelWidth, height: image.pixelHeight };
}

/** Columns and rows for a number of images per page, the long way along the page's long side. */
export function gridFor(perPage: number, landscape: boolean): { columns: number; rows: number } {
  const grids: Record<number, [number, number]> = {
    1: [1, 1],
    2: [1, 2],
    4: [2, 2],
    6: [2, 3],
    9: [3, 3],
  };
  const [columns, rows] = grids[perPage] ?? [1, 1];
  return landscape ? { columns: rows, rows: columns } : { columns, rows };
}

/** Places an image of `size` in a cell: whole and centred (fit), or covering it and trimmed (fill). */
export function placeInCell(
  size: { width: number; height: number },
  cell: Box,
  mode: Options['fit'],
): Omit<Placement, 'image'> {
  const scale =
    mode === 'fill'
      ? Math.max(cell.width / size.width, cell.height / size.height)
      : Math.min(cell.width / size.width, cell.height / size.height);
  const width = size.width * scale;
  const height = size.height * scale;
  const box = {
    x: cell.x + (cell.width - width) / 2,
    y: cell.y + (cell.height - height) / 2,
    width,
    height,
  };
  return mode === 'fill' ? { ...box, clip: cell } : box;
}

/** Where every image goes, page by page. Pure. */
export function planPages(
  sizes: readonly { width: number; height: number }[],
  options: Options,
): PagePlan[] {
  if (sizes.length === 0) throw new ToolError(s.noImages);
  const margin = mmToPoints(options.margin);
  if (options.pageSize === 'image') {
    return sizes.map((size, image) => {
      let width = size.width * POINTS_PER_PIXEL;
      let height = size.height * POINTS_PER_PIXEL;
      const room = MAX_PAGE_SIDE - margin * 2;
      if (room <= 0) throw new ToolError(s.marginsTooLarge);
      const shrink = Math.min(1, room / Math.max(width, height));
      width = Math.max(1, width * shrink);
      height = Math.max(1, height * shrink);
      return {
        width: width + margin * 2,
        height: height + margin * 2,
        items: [{ image, x: margin, y: margin, width, height }],
      };
    });
  }

  const perPage = Number(options.perPage) || 1;
  const pages: PagePlan[] = [];
  for (let start = 0; start < sizes.length; start += perPage) {
    const group = sizes.slice(start, start + perPage);
    const wide = group.filter((size) => size.width > size.height).length;
    const landscape =
      options.orientation === 'landscape' ||
      (options.orientation === 'auto' && wide > group.length / 2);
    const { width, height } = paperPoints(options.pageSize, landscape ? 'landscape' : 'portrait');
    const { columns, rows } = gridFor(perPage, landscape);
    const cellWidth = (width - margin * 2 - margin * (columns - 1)) / columns;
    const cellHeight = (height - margin * 2 - margin * (rows - 1)) / rows;
    if (cellWidth < 1 || cellHeight < 1) throw new ToolError(s.marginsTooLarge);
    const items = group.map((size, offset) => {
      const column = offset % columns;
      const row = Math.floor(offset / columns);
      const cell = {
        x: margin + column * (cellWidth + margin),
        // PDF y grows upwards: the first row is at the top.
        y: height - margin - (row + 1) * cellHeight - row * margin,
        width: cellWidth,
        height: cellHeight,
      };
      return { image: start + offset, ...placeInCell(size, cell, options.fit) };
    });
    pages.push({ width, height, items });
  }
  return pages;
}

/**
 * Refuses, by its name, an image the PDF writer cannot take: a PNG (or an
 * image redrawn as one) over the pixels the writer can decode. JPEGs are
 * embedded without decoding and have no such limit. Checked as each image is
 * read, before the rest are.
 */
export function checkImage(
  image: Pick<ImageBlock, 'format' | 'pixelWidth' | 'pixelHeight'>,
  name: string,
): void {
  if (image.format === 'png' && image.pixelWidth * image.pixelHeight > MAX_PNG_PIXELS) {
    throw new ToolError(
      s.tooManyPixels(name, image.pixelWidth, image.pixelHeight, MAX_PNG_PIXELS / 1_000_000),
    );
  }
}

/**
 * The buffers holding the images' bytes, each once, so they can be moved to
 * the worker instead of copied: a copy of hundreds of megabytes doubles the
 * memory held and stalls the page while it is made.
 */
export function imageBuffers(images: readonly Pick<ImageBlock, 'data'>[]): ArrayBuffer[] {
  return [...new Set(images.map((image) => image.data.buffer as ArrayBuffer))];
}

export function pdfName(names: readonly string[]): string {
  const [first] = names;
  return names.length === 1 && first ? `${baseName(first)}.pdf` : 'images.pdf';
}
