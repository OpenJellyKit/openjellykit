import { drawQr } from '@/engines/qr-matrix';
import { code } from '@/lib/strings';
import {
  MM_PER_INCH,
  SAFE_MM,
  type CardGeometry,
  type DrawOp,
  type FontFace,
  type Measure,
  type Weight,
} from './logic';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const FAMILIES: Record<FontFace, string> = {
  sans: code`Helvetica, Arial, sans-serif`,
  serif: code`Georgia, 'Times New Roman', serif`,
};

function cssFont(size: number, weight: Weight, font: FontFace): string {
  return code`${weight === 'bold' ? '700' : '400'} ${size}px ${FAMILIES[font]}`;
}

let measuring: Context | null = null;

/** Measures text with the browser's own fonts, in millimetres. */
export const measureText: Measure = (text, size, weight, font) => {
  if (!measuring) {
    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(1, 1)
        : document.createElement('canvas');
    measuring = canvas.getContext('2d') as Context | null;
  }
  if (!measuring) return text.length * size * 0.55;
  // Measured at 100 units per millimetre for precision, then scaled back.
  measuring.font = cssFont(size * 100, weight, font);
  return measuring.measureText(text).width / 100;
};

/**
 * Paints a side's operations at `dpi`, with the bleed's top-left corner at the
 * canvas origin. Guides show the cut and safe lines on screen only.
 */
export function paintSide(
  context: Context,
  ops: readonly DrawOp[],
  geometry: CardGeometry,
  dpi: number,
  font: FontFace,
  guides: boolean,
): void {
  const scale = dpi / MM_PER_INCH;
  const px = (mm: number) => (mm + geometry.bleed) * scale;
  for (const op of ops) {
    if (op.kind === 'rect') {
      context.fillStyle = op.color;
      context.fillRect(px(op.x), px(op.y), op.width * scale, op.height * scale);
    } else if (op.kind === 'text') {
      context.fillStyle = op.color;
      context.font = cssFont(op.size * scale, op.weight, font);
      context.textAlign = op.align;
      context.textBaseline = 'alphabetic';
      // The size is the em height; the baseline sits about a fifth above its bottom.
      context.fillText(op.text, px(op.x), px(op.y - op.size * 0.2), op.maxWidth * scale);
    } else {
      const cell = (op.size * scale) / op.matrix.size;
      // Whole-pixel cells keep modules crisp; centre what is left over.
      const whole = Math.max(1, Math.floor(cell));
      const offset = (op.size * scale - whole * op.matrix.size) / 2;
      drawQr(context, op.matrix, {
        x: Math.round(px(op.x) + offset),
        y: Math.round(px(op.y) + offset),
        cell: whole,
        color: op.color,
      });
    }
  }
  if (!guides) return;
  context.save();
  context.lineWidth = Math.max(1, scale * 0.15);
  context.strokeStyle = '#e0245e';
  context.setLineDash([scale * 1.2, scale * 0.8]);
  context.strokeRect(px(0), px(0), geometry.width * scale, geometry.height * scale);
  context.strokeStyle = '#2f80ed';
  context.setLineDash([scale * 0.3, scale * 0.6]);
  context.strokeRect(
    px(SAFE_MM),
    px(SAFE_MM),
    (geometry.width - SAFE_MM * 2) * scale,
    (geometry.height - SAFE_MM * 2) * scale,
  );
  context.restore();
}
