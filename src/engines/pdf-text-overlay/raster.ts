import { canvasToBlob, context2d, createCanvas, releaseCanvas } from '@/lib/files';
import { code } from '@/lib/strings';
import type { RasterRun, Rasterizer } from './index';

/** Pixels per point: four is sharp when printed at 288 dpi. */
const SCALE = 4;
/** Keeps every canvas inside what iPhones will draw (about 4096 by 4096). */
const MAX_SIDE = 4096;
const FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';
const RTL = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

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
  const rtl = RTL.test(text);
  const direction = rtl ? 'rtl' : 'ltr';
  const textAlign = rtl ? 'right' : 'left';
  const probe = measuringContext();
  probe.font = font(style.fontSize);
  probe.direction = direction;
  probe.textAlign = textAlign;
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
  const left = rtl ? 0 : Math.max(0, metrics.actualBoundingBoxLeft || 0);
  const rightPad = rtl ? Math.max(0, metrics.actualBoundingBoxRight || 0) : 0;
  const width = rtl
    ? Math.max(metrics.width, metrics.actualBoundingBoxLeft || 0) + rightPad
    : left + Math.max(metrics.width, metrics.actualBoundingBoxRight || 0);
  const scale = Math.min(SCALE, MAX_SIDE / Math.max(width, ascent + descent, 1));

  const pixelWidth = Math.min(MAX_SIDE, Math.max(1, Math.ceil(width * scale)));
  const pixelHeight = Math.min(MAX_SIDE, Math.max(1, Math.ceil((ascent + descent) * scale)));
  const canvas = createCanvas(pixelWidth, pixelHeight);
  try {
    const context = context2d(canvas);
    context.font = font(size * scale);
    context.direction = direction;
    context.textAlign = textAlign;
    context.fillStyle = style.color;
    context.textBaseline = 'alphabetic';
    const drawX = rtl ? pixelWidth - rightPad * scale : left * scale;
    context.fillText(text, drawX, ascent * scale);
    const blob = await canvasToBlob(canvas, 'image/png');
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
