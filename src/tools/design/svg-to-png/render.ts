import { ToolError } from '@/lib/errors';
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
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new ToolError(s.cannotDraw, { detail: s.cannotDrawDetail }));
      image.src = url;
    });
    signal.throwIfAborted();
    return renderScaled(image, width, height, { background });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A canvas holding a foreignObject is tainted in some browsers and refuses to export. */
export function isTaintError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'SecurityError';
}
