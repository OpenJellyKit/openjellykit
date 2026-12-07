/** Clipboard helpers that fail soft: each resolves to whether it worked. */

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return legacyCopy(text);
  }
}

function legacyCopy(text: string): boolean {
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Whether this browser lets a page put an image on the clipboard at all. */
export function canCopyImage(): boolean {
  return (
    typeof ClipboardItem !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function'
  );
}

/**
 * Copies an image. Pass the image, a promise of it, or a function that makes
 * it; anything that is not a PNG is redrawn as one, because PNG is the only
 * image format every browser takes on the clipboard.
 *
 * Call it directly from the click or tap, before awaiting anything. Safari
 * only allows a copy that starts in the same turn as the tap, so the clipboard
 * is handed a promise of the image there and then, and the image is made
 * while the clipboard waits.
 */
export async function copyImage(
  source: Blob | Promise<Blob> | (() => Blob | Promise<Blob>),
): Promise<boolean> {
  if (!canCopyImage()) return false;
  let png: Promise<Blob>;
  try {
    png = Promise.resolve(typeof source === 'function' ? source() : source).then(toPng);
  } catch {
    return false;
  }
  // Read below on every path; this only stops a failure from being reported
  // as unhandled when the clipboard rejects before looking at it.
  png.catch(() => undefined);
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    return true;
  } catch {
    // Older Chromium takes a Blob but not a promise of one.
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': await png })]);
      return true;
    } catch {
      return false;
    }
  }
}

async function toPng(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob;
  const {
    canvasToBlob,
    context2d,
    createCanvas,
    decodeImage,
    MAX_CANVAS_SIDE,
    maxCanvasPixels,
    releaseCanvas,
  } = await import('./files');
  const bitmap = await decodeImage(blob);
  let canvas: ReturnType<typeof createCanvas> | null = null;
  try {
    if (
      bitmap.width > MAX_CANVAS_SIDE ||
      bitmap.height > MAX_CANVAS_SIDE ||
      bitmap.width * bitmap.height > maxCanvasPixels()
    ) {
      throw new RangeError('Image exceeds maximum canvas size');
    }
    canvas = createCanvas(bitmap.width, bitmap.height);
    context2d(canvas).drawImage(bitmap, 0, 0);
    return await canvasToBlob(canvas, 'image/png');
  } finally {
    releaseCanvas(canvas);
    bitmap.close();
  }
}

/**
 * Copies a PNG that is still being made: `copyImage` with a function, kept under this name for the
 * callers that use it. Call it straight from the click handler, before any `await`.
 */
export function copyImageFrom(make: () => Promise<Blob>): Promise<boolean> {
  return copyImage(make);
}

/** Reads text from the clipboard, or null if the browser or person said no. */
export async function readClipboardText(): Promise<string | null> {
  try {
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}
