/** Browser canvas-writable image format probe, split out of `@/lib/files` for tree-shaking. */

/** The image types a canvas may be able to write, in order of how widely they are written. */
export const CANVAS_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const;
export type CanvasImageType = (typeof CANVAS_IMAGE_TYPES)[number];

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

/** Whether a file's first bytes are those of `type`: what a browser really wrote, whatever it says. */
export function startsAs(type: CanvasImageType, head: Uint8Array): boolean {
  switch (type) {
    case 'image/jpeg':
      return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    case 'image/png':
      return ascii(head, 0, 8) === '\x89PNG\r\n\x1a\n';
    case 'image/webp':
      return ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 4) === 'WEBP';
    case 'image/avif':
      return ascii(head, 4, 4) === 'ftyp' && /avi[fs]/.test(ascii(head, 8, 24));
  }
}

function tinyCanvas(): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(2, 2);
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 2;
  return canvas;
}

let writable: Promise<CanvasImageType[]> | undefined;
let writableNow: readonly CanvasImageType[] | null = null;
/** The synchronous probe's answer: undefined until it has been tried, null if it could not tell. */
let firstGuess: readonly CanvasImageType[] | null | undefined;

/** The first bytes behind a data URL: 44 base64 characters are 33 bytes, all `startsAs` reads. */
function dataUrlHead(url: string): Uint8Array {
  const comma = url.indexOf(',');
  const binary = atob(url.slice(comma + 1, comma + 45));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

/**
 * The probe below, answered at once on a page with `toDataURL`, which writes synchronously, and
 * checked by the same bytes. It only lets an interface show its formats on its first render
 * instead of appearing a moment later and pushing the page down: the asynchronous probe, which
 * writes the way the tools do (`convertToBlob` where there is one), still runs and has the last
 * word. Null where it cannot tell: no document, no 2D context, or not even a PNG came back,
 * which every browser writes.
 */
function guessNow(): CanvasImageType[] | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillRect(0, 0, 1, 1);
    const found: CanvasImageType[] = [];
    for (const type of CANVAS_IMAGE_TYPES) {
      try {
        if (startsAs(type, dataUrlHead(canvas.toDataURL(type, 0.5)))) found.push(type);
      } catch {
        // Not writable here.
      }
    }
    return found.includes('image/png') ? found : null;
  } catch {
    return null;
  }
}

/**
 * The image types this browser's canvas really writes, found once per visit by writing a tiny
 * canvas in each and reading the bytes back (Safari hands back a PNG for WebP, most browsers for
 * AVIF). Light enough for any page; `@/engines/image-canvas` answers from it too.
 */
export function writableImageTypes(): Promise<CanvasImageType[]> {
  writable ??= (async () => {
    const found: CanvasImageType[] = [];
    for (const type of CANVAS_IMAGE_TYPES) {
      try {
        const canvas = tinyCanvas();
        const context = canvas.getContext('2d') as
          CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
        if (!context) continue;
        context.fillRect(0, 0, 1, 1);
        const blob =
          'convertToBlob' in canvas
            ? await canvas.convertToBlob({ type, quality: 0.5 })
            : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.5));
        if (blob && startsAs(type, new Uint8Array(await blob.slice(0, 32).arrayBuffer()))) {
          found.push(type);
        }
      } catch {
        // Not writable here.
      }
    }
    writableNow = found;
    return found;
  })();
  return writable;
}

/** What `writableImageTypes()` found, once it has; null before. */
export function knownWritableImageTypes(): readonly CanvasImageType[] | null {
  return writableNow;
}

/**
 * What an interface may start from: what `writableImageTypes()` found once it has, and before
 * that, on a page, a synchronous probe's answer (see `guessNow`), tried once per visit. Null when
 * neither knows. Anything that writes a file asks `writableImageTypes()` itself.
 */
export function likelyWritableImageTypes(): readonly CanvasImageType[] | null {
  if (writableNow) return writableNow;
  if (firstGuess === undefined) firstGuess = guessNow();
  return firstGuess;
}
