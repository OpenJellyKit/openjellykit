/**
 * Reads a PDF with pdf.js: each page's text runs with the style of their
 * font, and the images it draws, encoded for the document. Browser only (it
 * draws images on a canvas).
 *
 * The shared helper `openPdf` cannot ask pdf.js for font names, and the
 * `pdf-text` engine's runs carry no font, so the document is opened here
 * through the same self-hosted pdf.js with `fontExtraProperties` on, which
 * makes each font's PostScript name ("Arial-BoldMT") available.
 */
import { toRuns } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import { canvasToBlob, context2d, createCanvas } from '@/lib/files';
import { loadPdfJs, type PDFDocumentProxy, type PDFPageProxy } from '@/lib/vendor/pdfjs';
import { absoluteVendorUrl, vendorUrls } from '@/lib/vendor/urls';
import {
  checkPageCount,
  findImageDraws,
  fontStyle,
  isOpaque,
  isRawImage,
  keepImage,
  levelMatrix,
  MAX_IMAGE_BYTES,
  MAX_IMAGES,
  rawToRgba,
  storedSize,
  textQuarterTurns,
  transformBox,
  transformItems,
  type EncodedImage,
  type PageContent,
  type PlacedImage,
  type RawImage,
  type StyledRun,
} from './logic';
import { s } from './strings';

const OBJECT_WAIT_MS = 15_000;
const JPEG_QUALITY = 0.85;

export type ReadResult = {
  title: string | null;
  pages: PageContent[];
  images: EncodedImage[];
  skippedImages: number;
};

type ObjectStore = PDFPageProxy['objs'];

/** An object from a pdf.js store, waiting for it to arrive, but not forever. */
function resolveObject(store: ObjectStore, id: string): Promise<unknown> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), OBJECT_WAIT_MS);
    const done = (value: unknown) => {
      clearTimeout(timer);
      resolve(value);
    };
    store.get(id, done, () => done(null));
  });
}

async function openWithFontNames(data: Uint8Array): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfJs();
  try {
    return await pdfjs.getDocument({
      data,
      cMapUrl: absoluteVendorUrl(vendorUrls.pdfjs.cmaps),
      cMapPacked: true,
      standardFontDataUrl: absoluteVendorUrl(vendorUrls.pdfjs.standardFonts),
      wasmUrl: absoluteVendorUrl(vendorUrls.pdfjs.wasm),
      iccUrl: absoluteVendorUrl(vendorUrls.pdfjs.iccs),
      disableAutoFetch: true,
      disableStream: true,
      fontExtraProperties: true,
    }).promise;
  } catch (cause) {
    const name = cause instanceof Error ? cause.name : '';
    if (name === 'PasswordException') {
      throw new ToolError(s.passwordProtected, { detail: s.passwordHelp, cause });
    }
    throw new ToolError(s.damaged, { detail: s.damagedHelp, cause });
  }
}

function titleOf(info: unknown): string | null {
  if (typeof info !== 'object' || info === null) return null;
  const title = (info as Record<string, unknown>).Title;
  return typeof title === 'string' && title.trim() !== '' ? title.trim() : null;
}

type Style = { bold: boolean; italic: boolean };

async function styleOf(
  page: PDFPageProxy,
  fontName: string,
  cache: Map<string, Style>,
): Promise<Style> {
  const known = cache.get(fontName);
  if (known) return known;
  const font = await resolveObject(page.commonObjs, fontName);
  const record = font !== null && typeof font === 'object' ? (font as Record<string, unknown>) : {};
  const style = fontStyle(record.name, {
    bold: record.bold,
    italic: record.italic,
    black: record.black,
  });
  cache.set(fontName, style);
  return style;
}

async function encodeImage(raw: RawImage): Promise<EncodedImage | null> {
  const size = storedSize(raw.width, raw.height);
  const canvas = createCanvas(size.width, size.height);
  try {
    const context = context2d(canvas);
    if (
      raw.bitmap !== undefined &&
      typeof ImageBitmap !== 'undefined' &&
      raw.bitmap instanceof ImageBitmap
    ) {
      context.drawImage(raw.bitmap, 0, 0, size.width, size.height);
    } else {
      const rgba = rawToRgba(raw);
      if (!rgba) return null;
      const full = createCanvas(raw.width, raw.height);
      context2d(full).putImageData(new ImageData(rgba, raw.width, raw.height), 0, 0);
      context.drawImage(full, 0, 0, size.width, size.height);
      full.width = 0;
      full.height = 0;
    }
    const opaque = isOpaque(context.getImageData(0, 0, size.width, size.height).data);
    const blob = opaque
      ? await canvasToBlob(canvas, 'image/jpeg', JPEG_QUALITY)
      : await canvasToBlob(canvas, 'image/png');
    return { data: new Uint8Array(await blob.arrayBuffer()), type: opaque ? 'jpg' : 'png' };
  } catch {
    // An image the browser cannot draw is left out and counted, not fatal.
    return null;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Every page's styled runs and, with `images`, the images it draws. Images
 * past the document's limits, or that cannot be read, are counted in
 * `skippedImages`. Takes over the buffer.
 */
export async function readPdf(
  data: Uint8Array,
  options: { signal: AbortSignal; images: boolean; onPage: (done: number, total: number) => void },
): Promise<ReadResult> {
  const { signal } = options;
  const pdf = await openWithFontNames(data);
  try {
    checkPageCount(pdf.numPages);
    signal.throwIfAborted();
    let title: string | null = null;
    try {
      title = titleOf((await pdf.getMetadata()).info);
    } catch {
      // A damaged information dictionary should not cost the text.
    }
    const { OPS } = await loadPdfJs();
    const styles = new Map<string, Style>();
    const pages: PageContent[] = [];
    const images: EncodedImage[] = [];
    let imageBytes = 0;
    let skippedImages = 0;
    for (let number = 1; number <= pdf.numPages; number += 1) {
      signal.throwIfAborted();
      options.onPage(number - 1, pdf.numPages);
      const page = await pdf.getPage(number);
      // The operator list loads the page's fonts (and decodes its images).
      const list = await page.getOperatorList();
      const content = await page.getTextContent();
      const items = content.items.filter(
        (item): item is typeof item & { str: string; fontName: string } =>
          typeof item === 'object' &&
          item !== null &&
          'str' in item &&
          typeof item.str === 'string',
      );
      // A page whose text runs sideways or upside down is turned to read level.
      const turns = textQuarterTurns(items);
      const level = levelMatrix(turns);
      const plain = toRuns(turns === 0 ? items : transformItems(items, level));
      const runs: StyledRun[] = [];
      for (let index = 0; index < plain.length; index += 1) {
        const run = plain[index];
        const item = items[index];
        if (!run || !item) continue;
        const style =
          typeof item.fontName === 'string'
            ? await styleOf(page, item.fontName, styles)
            : { bold: false, italic: false };
        runs.push({ ...run, ...style });
      }
      const [viewLeft = 0, viewBottom = 0, viewRight = 612, viewTop = 792] = page.view;
      const turned = transformBox(level, {
        x0: viewLeft,
        y0: viewBottom,
        x1: viewRight,
        y1: viewTop,
      });
      const { x0: left, y0: bottom, x1: right, y1: top } = turned;
      const placed: PlacedImage[] = [];
      if (options.images) {
        const hasText = runs.some((run) => run.text.trim() !== '');
        const pageArea = Math.abs((right - left) * (top - bottom));
        for (const draw of findImageDraws(list.fnArray, list.argsArray, OPS)) {
          signal.throwIfAborted();
          const box = transformBox(level, draw.box);
          if (!keepImage(box, pageArea, hasText)) continue;
          if (images.length >= MAX_IMAGES || imageBytes >= MAX_IMAGE_BYTES) {
            skippedImages += 1;
            continue;
          }
          const raw =
            draw.kind === 'inline'
              ? draw.image
              : await resolveObject(
                  draw.id.startsWith('g_') ? page.commonObjs : page.objs,
                  draw.id,
                );
          const encoded = isRawImage(raw) ? await encodeImage(raw) : null;
          if (!encoded) {
            skippedImages += 1;
            continue;
          }
          imageBytes += encoded.data.byteLength;
          placed.push({ index: images.length, ...box });
          images.push(encoded);
        }
      }
      pages.push({ number, view: [left, bottom, right, top], runs, images: placed });
      page.cleanup();
    }
    signal.throwIfAborted();
    return { title, pages, images, skippedImages };
  } finally {
    await pdf.loadingTask.destroy();
  }
}
