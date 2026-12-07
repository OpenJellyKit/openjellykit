/**
 * Draws planned pictures in the browser: each page is rendered by pdf.js onto a canvas of its
 * own, copied into the tall picture and released before the next. Kept to this folder: no engine
 * renders PDF pages yet, and tools cannot share code with each other.
 */
import { encodeCanvas, releaseCanvas } from '@/engines/image-canvas';
import { abortError, ToolError } from '@/lib/errors';
import type { PDFDocumentProxy } from '@/lib/vendor/pdfjs';
import type { PageBox, Part, PlacedPage } from './logic';
import { s } from './strings';

/** True when the canvas really holds the pixel at (x, y): a canvas past the browser's limit holds none. */
function holds(context: CanvasRenderingContext2D, x: number, y: number): boolean {
  try {
    return context.getImageData(x, y, 1, 1).data[3] === 255;
  } catch {
    return false;
  }
}

function context2dOf(
  canvas: HTMLCanvasElement,
  failure: () => ToolError,
): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) throw failure();
  return context;
}

/** The pages' boxes and rotations, read one page at a time without drawing anything. */
export async function measurePages(
  pdf: PDFDocumentProxy,
  indices: readonly number[],
  signal: AbortSignal,
  progress: (done: number) => void,
): Promise<PageBox[]> {
  const boxes: PageBox[] = [];
  for (const [position, index] of indices.entries()) {
    signal.throwIfAborted();
    progress(position);
    const page = await pdf.getPage(index + 1);
    try {
      signal.throwIfAborted();
      const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = page.view;
      boxes.push({ index, width: x1 - x0, height: y1 - y0, rotation: page.rotate });
    } finally {
      page.cleanup();
    }
  }
  return boxes;
}

async function drawPage(
  pdf: PDFDocumentProxy,
  placed: PlacedPage,
  target: CanvasRenderingContext2D,
  signal: AbortSignal,
): Promise<void> {
  const number = placed.index + 1;
  const failure = () => new ToolError(s.couldNotDrawPage(number), { detail: s.couldNotDrawDetail });
  const page = await pdf.getPage(number);
  let canvas: HTMLCanvasElement | null = null;
  try {
    signal.throwIfAborted();
    canvas = document.createElement('canvas');
    canvas.width = placed.width;
    canvas.height = placed.height;
    const context = context2dOf(canvas, failure);
    const shown = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: placed.width / shown.width });
    const task = page.render({ canvas, canvasContext: context, viewport });
    const stop = () => task.cancel();
    signal.addEventListener('abort', stop, { once: true });
    try {
      await task.promise;
    } catch (error) {
      if (signal.aborted) throw abortError();
      throw error;
    } finally {
      signal.removeEventListener('abort', stop);
    }
    signal.throwIfAborted();
    // pdf.js paints the page white first, so a canvas that really drew is opaque at its corner.
    if (!holds(context, placed.width - 1, placed.height - 1)) throw failure();
    target.drawImage(canvas, placed.x, placed.y);
  } finally {
    releaseCanvas(canvas);
    page.cleanup();
  }
}

/**
 * Draws one planned picture and encodes it. Before any page is drawn the canvas is checked to
 * really hold pixels at its far corner, and afterwards at the far corner of the last page, so a
 * picture past what this browser can draw ends in an error, never in a blank or cropped file.
 */
export async function drawPart(
  pdf: PDFDocumentProxy,
  part: Part,
  background: string,
  encode: { type: 'image/jpeg' | 'image/png'; quality: number },
  signal: AbortSignal,
  onPage: (placed: PlacedPage) => void,
): Promise<Blob> {
  const failure = () => new ToolError(s.couldNotDraw, { detail: s.couldNotDrawDetail });
  const canvas = document.createElement('canvas');
  try {
    canvas.width = part.width;
    canvas.height = part.height;
    const context = context2dOf(canvas, failure);
    context.fillStyle = background;
    context.fillRect(0, 0, part.width, part.height);
    if (!holds(context, part.width - 1, part.height - 1)) throw failure();
    for (const placed of part.pages) {
      signal.throwIfAborted();
      onPage(placed);
      await drawPage(pdf, placed, context, signal);
    }
    const last = part.pages[part.pages.length - 1];
    if (
      !last ||
      !holds(context, last.x + last.width - 1, last.y + last.height - 1) ||
      !holds(context, part.width - 1, part.height - 1)
    ) {
      throw failure();
    }
    signal.throwIfAborted();
    const blob = await encodeCanvas(canvas, encode);
    signal.throwIfAborted();
    return blob;
  } finally {
    releaseCanvas(canvas);
  }
}
