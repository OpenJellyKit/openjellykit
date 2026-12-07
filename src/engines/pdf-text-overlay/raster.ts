import { canvasToBlob, context2d, createCanvas, releaseCanvas } from '@/lib/files';
import { code } from '@/lib/strings';
import type { RasterRun, Rasterizer } from './index';

/** Pixels per point: four is sharp when printed at 288 dpi. */
const SCALE = 4;
/** Keeps every canvas inside what iPhones will draw (about 4096 by 4096). */
const MAX_SIDE = 4096;
const FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

let measuring: Context2D | undefined;

function measuringContext(): Context2D {
  measuring ??= context2d(createCanvas(1, 1));
  return measuring;
}

/**
 * Draws a run of text with the device's own fonts, which cover far more
 * scripts than the standard PDF fonts, and returns it as a PNG sized in points.
 * Needs a canvas, so it runs in a browser page or worker, not in Node.
 */
export const rasterizeWithCanvas: Rasterizer = async (text, style): Promise<RasterRun> => {
  const font = (px: number) => code`${style.bold ? '700' : '400'} ${px}px ${FAMILY}`;
  const probe = measuringContext();
  probe.font = font(style.fontSize);
  const metrics = probe.measureText(text);
  const size = style.fontSize;
  const ascent = Math.max(
    metrics.fontBoundingBoxAscent || 0,
    metrics.actualBoundingBoxAscent || 0,
    size * 0.8,
  );
  const descent = Math.max(
    metrics.fontBoundingBoxDescent || 0,
    metrics.actualBoundingBoxDescent || 0,
    size * 0.2,
  );
  const left = Math.max(0, metrics.actualBoundingBoxLeft || 0);
  const width = left + Math.max(metrics.width, metrics.actualBoundingBoxRight || 0);
  const scale = Math.min(SCALE, MAX_SIDE / Math.max(width, ascent + descent, 1));

  const canvas = createCanvas(Math.ceil(width * scale), Math.ceil((ascent + descent) * scale));
  try {
    const context = context2d(canvas);
    context.font = font(size * scale);
    context.fillStyle = style.color;
    context.textBaseline = 'alphabetic';
    context.fillText(text, left * scale, ascent * scale);
    const blob = await canvasToBlob(canvas, 'image/png');
    const pixelWidth = canvas.width;
    const pixelHeight = canvas.height;
    return {
      png: new Uint8Array(await blob.arrayBuffer()),
      width: pixelWidth / scale,
      ascent,
      descent: pixelHeight / scale - ascent,
    };
  } finally {
    releaseCanvas(canvas);
  }
};
