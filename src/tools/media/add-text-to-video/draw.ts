/**
 * Drawing a caption's image (browser only). The same image is drawn on the preview and handed to
 * the encoder, so the preview shows the captions exactly as they will be saved.
 */
import { drawTextLines, type FontFamily } from '@/engines/image-text-layer';
import { context2d, createCanvas, type CanvasLike } from '@/lib/files';
import type { Caption, CaptionLayout } from './logic';

/** The caption's image: its box (if any), then the text with its outline (if any). */
export function drawCaption(caption: Caption, layout: CaptionLayout): CanvasLike {
  const canvas = createCanvas(layout.width, layout.height);
  const context = context2d(canvas);
  if (caption.backing === 'box') {
    context.globalAlpha = Math.min(1, Math.max(0, caption.boxOpacity / 100));
    context.fillStyle = caption.backColor;
    context.fillRect(0, 0, layout.width, layout.height);
    context.globalAlpha = 1;
  }
  // The base direction of each line: right-to-left text keeps its punctuation where it belongs.
  context.direction = layout.direction;
  drawTextLines(
    context,
    layout.lines,
    { x: layout.pad, y: layout.pad, width: layout.width - 2 * layout.pad },
    layout.fontSize,
    layout.lineHeight,
    layout.align,
    {
      family: caption.font as FontFamily,
      bold: caption.bold,
      color: caption.color,
      ...(layout.outline > 0
        ? { outline: { width: layout.outline, color: caption.backColor } }
        : {}),
    },
  );
  return canvas;
}

/** Draws `images` at their layouts over what `context` already holds. */
export function drawOver(
  context: CanvasRenderingContext2D,
  layouts: readonly CaptionLayout[],
  images: ReadonlyMap<number, CanvasLike>,
): void {
  for (const layout of layouts) {
    const image = images.get(layout.index);
    if (image) context.drawImage(image, layout.x, layout.y, layout.width, layout.height);
  }
}
