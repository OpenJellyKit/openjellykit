import { abortError, ToolError } from '@/lib/errors';
import { renderScaled, type CanvasLike } from '@/lib/files';
import { s } from './strings';

/**
 * Draws SVG markup through an <img>. In that context browsers run no scripts
 * and fetch no external resources, so an untrusted file cannot act.
 */
export async function drawSvg(
  markup: string,
  width: number,
  height: number,
  background: string | undefined,
  signal: AbortSignal,
): Promise<CanvasLike> {
  signal.throwIfAborted();
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
  const image = new Image();
  image.decoding = 'async';
  try {
    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        image.onload = null;
        image.onerror = null;
        signal.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        cleanup();
        image.src = '';
        reject(abortError());
      };
      if (signal.aborted) {
        onAbort();
        return;
      }
      image.onload = () => {
        cleanup();
        resolve();
      };
      image.onerror = () => {
        cleanup();
        reject(new ToolError(s.cannotDraw, { detail: s.cannotDrawDetail }));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      image.src = url;
    });
    signal.throwIfAborted();
    return renderScaled(image, width, height, { background });
  } finally {
    image.onload = null;
    image.onerror = null;
    image.src = '';
    URL.revokeObjectURL(url);
  }
}

/** A canvas holding a foreignObject is tainted in some browsers and refuses to export. */
export function isTaintError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'SecurityError';
}
