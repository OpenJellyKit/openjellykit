import { drawImageInBox, embedImage, type ImageBlock } from '@/engines/pdf-compose';
import { assemblePages, describePdf, openPdf, savePdf, type PageRef } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';
import {
  checkPngData,
  checkPngIntact,
  planImagePages,
  shownSize,
  uprightSize,
  type SequenceItem,
  type Size,
} from './logic';

// Kept apart from logic.ts so the page does not load the PDF writer: only the worker does.

export type CombineInput =
  | { kind: 'pdf'; name: string; data: Blob | Uint8Array }
  | { kind: 'image'; name: string; block: ImageBlock };

function unreadable(name: string, cause: unknown): ToolError {
  return new ToolError(s.pdfUnreadable(name), { detail: s.pdfUnreadableDetail, cause });
}

type Rect = { x: number; y: number; width: number; height: number };

/**
 * What a viewer shows of a page: its crop box, clipped to its media box, as
 * the format defines. Falls back to the media box when the crop box misses it.
 */
function visibleBox(page: { getMediaBox(): Rect; getCropBox(): Rect }): Size {
  const span = (box: Rect) => ({
    left: Math.min(box.x, box.x + box.width),
    right: Math.max(box.x, box.x + box.width),
    bottom: Math.min(box.y, box.y + box.height),
    top: Math.max(box.y, box.y + box.height),
  });
  const media = span(page.getMediaBox());
  const crop = span(page.getCropBox());
  const width = Math.min(media.right, crop.right) - Math.max(media.left, crop.left);
  const height = Math.min(media.top, crop.top) - Math.max(media.bottom, crop.bottom);
  return width > 0 && height > 0
    ? { width, height }
    : { width: media.right - media.left, height: media.top - media.bottom };
}

async function bytesOf(data: Blob | Uint8Array): Promise<Uint8Array> {
  return data instanceof Uint8Array ? data : new Uint8Array(await data.arrayBuffer());
}

/**
 * One PDF of every input in order. PDF pages are copied as they are, through
 * pdf-pages (no re-encoding); each image gets a page of its own, planned by
 * `planImagePages`, and is embedded once as the bytes it was given.
 */
export async function buildCombinedPdf(
  inputs: readonly CombineInput[],
  options: Options,
  context: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const { signal, onProgress } = context;
  const steps = inputs.length + 1;
  const opened = [];
  const sequence: SequenceItem[] = [];
  for (const [index, input] of inputs.entries()) {
    signal?.throwIfAborted();
    if (input.kind === 'pdf') {
      const document = await openPdf(await bytesOf(input.data), { name: input.name }).catch(
        (cause: unknown) => {
          // pdf-lib reads some damaged files without complaint and then fails on the
          // first question about them; that is the same damaged file, said the same way.
          throw cause instanceof ToolError ? cause : unreadable(input.name, cause);
        },
      );
      let pages;
      try {
        const { pages: facts } = describePdf(document);
        pages = document
          .getPages()
          .map((page, at) =>
            shownSize({ ...visibleBox(page), rotation: facts[at]?.rotation ?? 0 }),
          );
      } catch (cause) {
        throw unreadable(input.name, cause);
      }
      opened.push(document);
      sequence.push({ kind: 'pdf', pages });
    } else {
      const block = input.block;
      const orientation = block.format === 'jpeg' ? (block.orientation ?? 1) : 1;
      opened.push(null);
      sequence.push({
        kind: 'image',
        size: uprightSize({ width: block.pixelWidth, height: block.pixelHeight }, orientation),
      });
    }
    onProgress?.((index + 1) / steps / 2);
  }
  const plan = planImagePages(sequence, options);

  const refs: PageRef[] = [];
  for (const document of opened) {
    if (!document) continue;
    for (let index = 0; index < document.getPageCount(); index += 1) refs.push({ document, index });
  }
  const { PDFDocument } = await import('pdf-lib');
  const target =
    refs.length > 0
      ? await assemblePages(refs, { signal })
      : await PDFDocument.create({ updateMetadata: false });

  let position = 0;
  for (const [index, input] of inputs.entries()) {
    signal?.throwIfAborted();
    const placed = plan[index];
    if (input.kind === 'pdf' || !placed) {
      position += opened[index]?.getPageCount() ?? 0;
      continue;
    }
    const block = input.block;
    const page = target.insertPage(position, [placed.page.width, placed.page.height]);
    position += 1;
    if (block.format === 'png')
      await checkPngData(checkPngIntact(block.data, input.name), input.name);
    const image = await embedImage(target, block).catch((cause: unknown) => {
      throw new ToolError(s.imageUnreadable(input.name), {
        detail: cause instanceof ToolError ? cause.message : s.imageDamagedDetail,
        cause,
      });
    });
    const orientation = block.format === 'jpeg' ? (block.orientation ?? 1) : 1;
    await drawImageInBox(page, image, placed.box, orientation);
    onProgress?.(0.5 + (index + 1) / inputs.length / 2);
  }
  signal?.throwIfAborted();
  return savePdf(target);
}
