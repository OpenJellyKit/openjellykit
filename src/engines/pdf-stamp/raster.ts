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
    const font = (scale: number) => code`${style.size * scale}px ${FAMILIES[style.font]}`;
    const probe = measuringContext();
    probe.font = font(SCALE);
    const wide = probe.measureText(text).width;
    // Keep the bitmap within what every browser will draw, at some cost in sharpness.
    const scale = Math.min(SCALE, (MAX_SIDE - 4) / Math.max(1, wide / SCALE));

    probe.font = font(scale);
    const metrics = probe.measureText(text);
    const px = style.size * scale;
    const ascent = Math.ceil(
      metrics.fontBoundingBoxAscent || metrics.actualBoundingBoxAscent || px * 0.8,
    );
    const descent = Math.ceil(
      metrics.fontBoundingBoxDescent || metrics.actualBoundingBoxDescent || px * 0.2,
    );
    const width = Math.max(1, Math.ceil(metrics.width));
    const height = Math.max(1, ascent + descent);

    const canvas = createCanvas(width, height);
    try {
      const context = context2d(canvas);
      context.font = font(scale);
      context.direction = RTL.test(text) ? 'rtl' : 'ltr';
      context.textAlign = 'left';
      context.textBaseline = 'alphabetic';
      context.fillStyle = cssColor(style.color);
      context.fillText(text, 0, ascent);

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
