import { drawTextLines } from '@/engines/image-text-layer';
import { context2d, createCanvas } from '@/lib/files';
import { LINE_HEIGHT, type StampImage, type StampPlan } from './logic';
import type { Options } from './options';

type StyleOptions = Pick<Options, 'font' | 'bold' | 'color' | 'outline' | 'outlineColor'>;

/**
 * Draws the text once, on a transparent layer of its own, with the browser's own text drawing
 * (so emoji, CJK, right-to-left text and combining marks come out as the system draws them).
 * This runs on the page, where every browser has a canvas; the worker only lays the pixels over
 * each frame, so no browser needs a canvas inside a worker.
 */
export function renderStamp(plan: StampPlan, options: StyleOptions): StampImage {
  const canvas = createCanvas(plan.width, plan.height);
  try {
    const context = context2d(canvas);
    drawTextLines(
      context,
      plan.lines,
      { x: plan.pad, y: plan.pad, width: plan.blockWidth },
      plan.fontSize,
      LINE_HEIGHT,
      plan.align,
      {
        family: options.font,
        bold: options.bold,
        color: options.color,
        outline:
          options.outline > 0
            ? { width: plan.outlineWidth, color: options.outlineColor }
            : undefined,
      },
    );
    const { data } = context.getImageData(0, 0, plan.width, plan.height);
    return { rgba: data, width: plan.width, height: plan.height };
  } finally {
    // Freed now rather than at the next collection: the layer is redrawn as the person types.
    canvas.width = 1;
    canvas.height = 1;
  }
}
