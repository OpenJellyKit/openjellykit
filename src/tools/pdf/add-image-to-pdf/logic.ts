import type { ImageBlock } from '@/engines/pdf-compose';
import { readGeometry } from '@/engines/pdf-page-geometry';
import { openPdf, parsePageRanges, pdfFileName, savePdf } from '@/engines/pdf-pages';
import {
  anchorBox,
  displaySize,
  mmToPt,
  toPageSpace,
  type PageBox,
  type StampPosition,
} from '@/engines/pdf-stamp';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** An image ready to embed: JPEG or PNG bytes, with a JPEG's EXIF orientation. */
export type PlaceableImage = Pick<
  ImageBlock,
  'data' | 'format' | 'pixelWidth' | 'pixelHeight' | 'orientation'
>;

/** True when the bytes start like a PDF (some writers put a little junk first). */
export function isPdf(bytes: Uint8Array): boolean {
  const head = bytes.subarray(0, 1024);
  for (let at = 0; at + 4 < head.length; at += 1) {
    if (
      head[at] === 0x25 &&
      head[at + 1] === 0x50 &&
      head[at + 2] === 0x44 &&
      head[at + 3] === 0x46
    ) {
      return true;
    }
  }
  return false;
}

/** Largest image taken, in bytes. A stamp or logo is far smaller; this keeps decoding safe. */
export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;

/** Refuses an image file over MAX_IMAGE_BYTES. */
export function checkImageSize(name: string, bytes: number): void {
  if (bytes > MAX_IMAGE_BYTES) {
    throw new ToolError(s.imageTooLarge(name), { detail: s.imageTooLargeDetail });
  }
}

/** Height over width of the image as it is seen: EXIF orientations 5 to 8 turn it a quarter. */
export function uprightRatio(image: PlaceableImage): number {
  const turned = image.format === 'jpeg' && (image.orientation ?? 1) >= 5;
  return turned ? image.pixelWidth / image.pixelHeight : image.pixelHeight / image.pixelWidth;
}

export function checkOptions(options: Options): void {
  if (!(options.width >= 1 && options.width <= 100)) throw new ToolError(s.widthRange);
  if (!(options.opacity >= 5 && options.opacity <= 100)) throw new ToolError(s.opacityRange);
  if (!(options.margin >= 0 && options.margin <= 200)) throw new ToolError(s.marginRange);
}

/** Where the image goes on a page, as the page is shown: lower-left corner `u`, `v` and size. */
export type Placement = { u: number; v: number; width: number; height: number };

/**
 * The image's place on one page. Its width is the chosen share of the shown
 * page width, its height follows its proportions, and it is made smaller if
 * needed to fit inside the margins. `pageNumber` (1-based) is for messages.
 */
export function placeOnPage(
  page: PageBox,
  ratio: number,
  options: Options,
  pageNumber: number,
): Placement {
  const shown = displaySize(page);
  const margin = mmToPt(options.margin);
  const room = { width: shown.width - 2 * margin, height: shown.height - 2 * margin };
  if (!(room.width > 0 && room.height > 0)) {
    throw new ToolError(s.marginTooLarge(pageNumber), { detail: s.marginTooLargeDetail });
  }
  let width = (shown.width * options.width) / 100;
  let height = width * ratio;
  const shrink = Math.min(1, room.width / width, room.height / height);
  width *= shrink;
  height *= shrink;
  const { u, v } = anchorBox(shown, { width, height }, options.position as StampPosition, margin);
  return { u, v, width, height };
}

const QUARTER: Record<number, [number, number]> = {
  0: [1, 0],
  90: [0, 1],
  180: [-1, 0],
  270: [0, -1],
};

/**
 * The PDF matrix that maps the unit square onto the placement, upright as the
 * page is shown, in the page's own coordinates.
 */
export function placementMatrix(
  page: PageBox,
  placement: Placement,
): [number, number, number, number, number, number] {
  const { x, y, angle } = toPageSpace(page, placement.u, placement.v);
  const [cos, sin] = QUARTER[angle] ?? [1, 0];
  const { width, height } = placement;
  // Adding zero turns -0 into 0, which reads better in the content stream.
  return [width * cos + 0, width * sin + 0, -height * sin + 0, height * cos + 0, x, y];
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}

/**
 * Draws the image on the chosen pages, on top of what is there. The image is
 * stored once and shared by every page; the rest of the file is kept as it was.
 */
export async function placeImage(
  pdfData: Uint8Array | ArrayBuffer,
  image: PlaceableImage,
  fileName: string,
  options: Options,
  hooks: { signal?: AbortSignal } = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; pages: number }> {
  checkOptions(options);
  const document = await openPdf(pdfData);
  hooks.signal?.throwIfAborted();
  const selected = [
    ...new Set(parsePageRanges(options.pages, document.getPageCount(), { allowDuplicates: true })),
  ].sort((a, b) => a - b);

  const [lib, compose] = await Promise.all([import('pdf-lib'), import('@/engines/pdf-compose')]);
  hooks.signal?.throwIfAborted();
  const embedded = await compose.embedImage(document, image);
  const ratio = uprightRatio(image);
  const orientation = image.format === 'jpeg' ? (image.orientation ?? 1) : 1;
  const opacity = options.opacity / 100;
  const state =
    opacity < 1
      ? document.context.register(
          document.context.obj({ Type: code`ExtGState`, ca: opacity, CA: opacity }),
        )
      : undefined;

  const pages = document.getPages();
  for (const index of selected) {
    hooks.signal?.throwIfAborted();
    const page = pages[index];
    if (!page) continue;
    const geometry = readGeometry(page);
    const box: PageBox = { ...geometry.visible, rotation: geometry.rotation };
    const [a, b, c, d, e, f] = placementMatrix(box, placeOnPage(box, ratio, options, index + 1));
    const [oa, ob, oc, od, oe, of] = compose.orientationMatrix(orientation);
    // A contents array shared with another page would carry the image onto that page too.
    const contents = page.node.get(lib.PDFName.of(code`Contents`));
    const shared = contents instanceof lib.PDFRef ? document.context.lookup(contents) : undefined;
    if (shared instanceof lib.PDFArray)
      page.node.set(lib.PDFName.of(code`Contents`), shared.clone());
    const name = page.node.newXObject(code`Image`, embedded.ref);
    page.pushOperators(
      lib.pushGraphicsState(),
      ...(state ? [lib.setGraphicsState(page.node.newExtGState(code`GS`, state))] : []),
      lib.concatTransformationMatrix(a, b, c, d, e, f),
      lib.concatTransformationMatrix(oa, ob, oc, od, oe, of),
      lib.drawObject(name),
      lib.popGraphicsState(),
    );
  }
  return {
    name: pdfFileName(fileName, s.suffix),
    data: await savePdf(document),
    pages: selected.length,
  };
}
