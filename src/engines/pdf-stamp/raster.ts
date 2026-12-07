/**
 * Draws a run of text to a canvas and hands back a PNG, for the characters the
 * standard PDF fonts have no glyphs for. The browser picks a system font that
 * has them, so any script it can display comes out right, shaping and
 * right-to-left order included.
 */
import { canvasToBlob, context2d, createCanvas, releaseCanvas } from '@/lib/files';
import { code } from '@/lib/strings';
import type { RasterText, StampStyle, TextRasterizer } from './types';

/** Canvas pixels per PDF point: about 288 dpi, sharp in print. */
const SCALE = 4;
/** iOS Safari draws nothing on canvases past about 4096 pixels a side. */
const MAX_SIDE = 4096;

const FAMILIES: Record<StampStyle['font'], string> = {
  sans: 'sans-serif',
  serif: 'serif',
  mono: 'monospace',
};

const RTL = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

let measuring: Context2D | undefined;

function measuringContext(): Context2D {
  measuring ??= context2d(createCanvas(1, 1));
  return measuring;
}

function cssColor({ r, g, b }: StampStyle['color']): string {
  const channel = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255);
  return code`rgb(${channel(r)}, ${channel(g)}, ${channel(b)})`;
}

/** A rasterizer for the main thread or a worker, built on the browser's canvas. */
export function canvasTextRasterizer(): TextRasterizer {
  return async (text: string, style: StampStyle): Promise<RasterText> => {
    const weight = style.bold ? '700 ' : '';
    const font = (scale: number) => code`${weight}${style.size * scale}px ${FAMILIES[style.font]}`;
    const rtl = RTL.test(text);
    const direction = rtl ? 'rtl' : 'ltr';
    const textAlign = rtl ? 'right' : 'left';
    const probe = measuringContext();
    probe.direction = direction;
    probe.textAlign = textAlign;
    probe.font = font(SCALE);
    const first = probe.measureText(text);
    const firstPx = style.size * SCALE;
    const firstAscent = Math.max(
      first.fontBoundingBoxAscent || 0,
      first.actualBoundingBoxAscent || 0,
      firstPx * 0.8,
    );
    const firstDescent = Math.max(
      first.fontBoundingBoxDescent || 0,
      first.actualBoundingBoxDescent || 0,
      firstPx * 0.2,
    );
    const firstWidth = rtl
      ? Math.max(first.width, first.actualBoundingBoxLeft || 0) +
        Math.max(0, first.actualBoundingBoxRight || 0)
      : Math.max(0, first.actualBoundingBoxLeft || 0) +
        Math.max(first.width, first.actualBoundingBoxRight || 0);
    const firstHeight = firstAscent + firstDescent;
    // Keep the bitmap within what every browser will draw, at some cost in sharpness.
    const scale = Math.min(
      SCALE,
      (MAX_SIDE - 4) / Math.max(1, firstWidth / SCALE, firstHeight / SCALE),
    );

    let metrics = first;
    if (scale !== SCALE) {
      probe.font = font(scale);
      metrics = probe.measureText(text);
    }
    const px = style.size * scale;
    const ascent = Math.ceil(
      Math.max(metrics.fontBoundingBoxAscent || 0, metrics.actualBoundingBoxAscent || 0, px * 0.8),
    );
    const descent = Math.ceil(
      Math.max(
        metrics.fontBoundingBoxDescent || 0,
        metrics.actualBoundingBoxDescent || 0,
        px * 0.2,
      ),
    );
    const rightPad = rtl ? Math.max(0, metrics.actualBoundingBoxRight || 0) : 0;
    const left = rtl ? 0 : Math.max(0, metrics.actualBoundingBoxLeft || 0);
    const rawWidth = rtl
      ? Math.max(metrics.width, metrics.actualBoundingBoxLeft || 0) + rightPad
      : left + Math.max(metrics.width, metrics.actualBoundingBoxRight || 0);
    const width = Math.min(MAX_SIDE, Math.max(1, Math.ceil(rawWidth)));
    const height = Math.min(MAX_SIDE, Math.max(1, ascent + descent));

    const canvas = createCanvas(width, height);
    try {
      const context = context2d(canvas);
      context.font = font(scale);
      context.direction = direction;
      context.textAlign = textAlign;
      context.textBaseline = 'alphabetic';
      context.fillStyle = cssColor(style.color);
      const drawX = rtl ? width - rightPad : left;
      context.fillText(text, drawX, ascent);

      const png = new Uint8Array(await (await canvasToBlob(canvas, 'image/png')).arrayBuffer());
      return {
        png,
        width: width / scale,
        height: height / scale,
        ascent: ascent / scale,
        descent: descent / scale,
      };
    } finally {
      releaseCanvas(canvas);
    }
  };
}
