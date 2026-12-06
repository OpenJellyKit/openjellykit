import {
  layoutText,
  placeBlock,
  type LinesBox,
  type Measure,
  type Size,
  type TextBlock,
  type TextStyle,
} from '@/engines/image-text-layer';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** Leading as a multiple of the text size: room for accents and descenders without gaps. */
export const LINE_HEIGHT = 1.2;

export type TextPlan = {
  /** Output canvas size. */
  width: number;
  height: number;
  /** Where the picture's top edge goes (below a bar placed above). */
  imageY: number;
  /** The caption bar, when the layout has one and there is text. */
  bar: { y: number; height: number } | null;
  block: TextBlock;
  box: LinesBox;
};

const pct = (value: number, of: number) => (of * (Number.isFinite(value) ? value : 0)) / 100;

/** Text size in whole pixels: at least 1. */
export function fontSizeFor(source: Size, options: Pick<Options, 'size'>): number {
  return Math.max(1, Math.round(pct(options.size, source.width)));
}

/** Where everything goes for a picture of `source` size. */
export function planText(source: Size, options: Options, measure: Measure): TextPlan {
  const fontSize = fontSizeFor(source, options);
  if (options.layout === 'overlay') {
    const margin = pct(options.margin, Math.min(source.width, source.height));
    const maxWidth = Math.max(fontSize, source.width - 2 * margin);
    const block = layoutText(options.text, maxWidth, fontSize, LINE_HEIGHT, measure);
    const at = placeBlock(source, block, { x: options.x / 100, y: options.y / 100 }, margin);
    return {
      width: source.width,
      height: source.height,
      imageY: 0,
      bar: null,
      block,
      box: { x: at.x, y: at.y, width: block.width },
    };
  }
  const padding = Math.round(pct(options.padding, source.width));
  const maxWidth = Math.max(fontSize, source.width - 2 * padding);
  const block = layoutText(options.text, maxWidth, fontSize, LINE_HEIGHT, measure);
  const barHeight = block.lines.length > 0 ? Math.ceil(block.height + 2 * padding) : 0;
  const barY = options.layout === 'above' ? 0 : source.height;
  return {
    width: source.width,
    height: source.height + barHeight,
    imageY: options.layout === 'above' ? barHeight : 0,
    bar: barHeight > 0 ? { y: barY, height: barHeight } : null,
    block,
    box: { x: padding, y: barY + padding, width: maxWidth },
  };
}

/** How the letters are painted, in pixels for this text size. */
export function textStyle(options: Options, fontSize: number): TextStyle {
  return {
    family: options.font,
    bold: options.bold,
    italic: options.italic,
    color: options.color,
    opacity: options.opacity / 100,
    outline:
      options.outline > 0
        ? { width: pct(options.outline, fontSize), color: options.outlineColor }
        : undefined,
    shadow: options.shadow
      ? {
          color: options.shadowColor,
          blur: fontSize * 0.15,
          offsetX: fontSize * 0.04,
          offsetY: fontSize * 0.06,
        }
      : undefined,
  };
}

/** Download name without extension. */
export function fileName(options: Pick<Options, 'layout'>): string {
  return options.layout === 'overlay' ? code`image-with-text` : code`image-captioned`;
}

/** The first line of the text, shortened, for the preview's description. */
export function textSummary(text: string, max = 60): string {
  const first =
    text
      .trim()
      .split(/\r\n?|\n/)[0]
      ?.trim() ?? '';
  const chars = Array.from(first);
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : first;
}
