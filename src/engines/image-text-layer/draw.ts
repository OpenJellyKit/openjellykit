import { context2d, createCanvas, type CanvasLike } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Measure, Point, TextAlign } from './layout';

/** Font families this engine can set: CSS stacks of fonts already on the device, nothing bundled. */
export const FONT_FAMILIES = ['sans', 'serif', 'mono', 'display', 'handwriting'] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];

const FONT_STACK: Record<FontFamily, string> = {
  sans: code`system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`,
  serif: code`Georgia, "Times New Roman", Times, serif`,
  mono: code`ui-monospace, Menlo, Consolas, "Liberation Mono", monospace`,
  display: code`Impact, Haettenschweiler, "Arial Narrow Bold", "Arial Black", sans-serif`,
  handwriting: code`"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive`,
};

export type FontStyle = {
  family: FontFamily;
  bold?: boolean;
  italic?: boolean;
};

export type TextStyle = FontStyle & {
  color: string;
  /** 0 to 1 for the whole block, outline and shadow included. Default 1. */
  opacity?: number;
  /** Width in pixels outside the letters. 0 or absent draws none. */
  outline?: { width: number; color: string };
  shadow?: { color: string; blur: number; offsetX: number; offsetY: number };
};

/** The CSS `font` shorthand for a style at `size` pixels. */
export function fontFor(size: number, style: FontStyle): string {
  const italic = style.italic ? code`italic ` : '';
  const weight = style.bold ? '700' : '400';
  return code`${italic}${weight} ${size}px ${FONT_STACK[style.family]}`;
}

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

let measuring: Context2D | undefined;

/** A `Measure` backed by a canvas that is created once and never drawn on. */
export function canvasMeasure(style: FontStyle): Measure {
  return (text, fontSize) => {
    measuring ??= context2d(createCanvas(1, 1));
    const font = fontFor(fontSize, style);
    if (measuring.font !== font) measuring.font = font;
    return measuring.measureText(text).width;
  };
}

export type LinesBox = {
  /** Top-left corner of the block. */
  x: number;
  y: number;
  /** Width the lines are aligned within. */
  width: number;
};

function paintLines(
  context: Context2D,
  lines: string[],
  box: LinesBox,
  fontSize: number,
  lineHeight: number,
  align: TextAlign,
  style: TextStyle,
): void {
  context.font = fontFor(fontSize, style);
  context.textAlign = align;
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  context.miterLimit = 2;
  const x =
    align === 'left' ? box.x : align === 'right' ? box.x + box.width : box.x + box.width / 2;
  const outline = style.outline && style.outline.width > 0 ? style.outline : null;
  const shadow = style.shadow;
  const setShadow = (on: boolean) => {
    context.shadowColor = on && shadow ? shadow.color : 'transparent';
    context.shadowBlur = on && shadow ? shadow.blur : 0;
    context.shadowOffsetX = on && shadow ? shadow.offsetX : 0;
    context.shadowOffsetY = on && shadow ? shadow.offsetY : 0;
  };
  lines.forEach((line, index) => {
    if (!line) return;
    const y = box.y + (index + 0.5) * fontSize * lineHeight;
    if (outline) {
      // The stroke is centred on the glyph edge, so twice the width leaves `width` outside.
      setShadow(true);
      context.strokeStyle = outline.color;
      context.lineWidth = outline.width * 2;
      context.strokeText(line, x, y);
      setShadow(false);
    } else {
      setShadow(true);
    }
    context.fillStyle = style.color;
    context.fillText(line, x, y);
  });
}

/**
 * Draws `lines` (from `wrapText` or `fitText`) with their block's top-left at `box`, each line
 * aligned within `box.width`. The shadow falls once, under the outline when there is one. Below
 * full opacity the block is drawn on a layer of its own first, so the fill and the outline do not
 * show through each other.
 */
export function drawTextLines(
  context: Context2D,
  lines: string[],
  box: LinesBox,
  fontSize: number,
  lineHeight: number,
  align: TextAlign,
  style: TextStyle,
): void {
  const opacity = Math.min(1, Math.max(0, style.opacity ?? 1));
  if (opacity === 0 || lines.length === 0) return;
  context.save();
  if (opacity === 1) {
    paintLines(context, lines, box, fontSize, lineHeight, align, style);
    context.restore();
    return;
  }
  const shadow = style.shadow;
  const pad = Math.ceil(
    fontSize +
      (style.outline?.width ?? 0) +
      (shadow ? shadow.blur * 2 + Math.max(Math.abs(shadow.offsetX), Math.abs(shadow.offsetY)) : 0),
  );
  const height = lines.length * fontSize * lineHeight;
  const layer: CanvasLike = createCanvas(box.width + pad * 2, height + pad * 2);
  try {
    const inner = { x: pad, y: pad, width: box.width };
    paintLines(context2d(layer), lines, inner, fontSize, lineHeight, align, {
      ...style,
      opacity: 1,
    });
    context.globalAlpha *= opacity;
    context.drawImage(layer, box.x - pad, box.y - pad);
  } finally {
    // Freed now rather than at the next collection: a batch draws one layer per image.
    layer.width = 1;
    layer.height = 1;
    context.restore();
  }
}

/**
 * Runs `draw` with the context moved so (0, 0) is `center` and turned by `degrees` clockwise; the
 * transform is restored afterwards.
 */
export function withRotation(
  context: Context2D,
  center: Point,
  degrees: number,
  draw: () => void,
): void {
  context.save();
  try {
    context.translate(center.x, center.y);
    context.rotate((degrees * Math.PI) / 180);
    draw();
  } finally {
    context.restore();
  }
}
