import {
  fitText,
  type FittedBlock,
  type LinesBox,
  type Measure,
  type Size,
  type TextStyle,
} from '@/engines/image-text-layer';
import type { Options } from './options';

/** Tight leading: meme captions are short, and stacked capitals have no descenders to clear. */
export const LINE_HEIGHT = 1.1;

/** Smallest text the fitting may shrink to, as a share of the image width (and never below 6 px). */
const MIN_SHARE = 0.02;

export type MemeBox = { slot: 'top' | 'middle' | 'bottom'; block: FittedBlock; box: LinesBox };

const pct = (value: number, of: number) => (of * (Number.isFinite(value) ? value : 0)) / 100;

/** The text as it will be drawn: capitals in the rules of its own language when asked. */
export function prepare(text: string, uppercase: boolean): string {
  return uppercase ? text.toLocaleUpperCase() : text;
}

/**
 * Each non-empty text fitted to its own box, as large as it can be up to the maximum size: top
 * against the top margin, bottom against the bottom margin, middle centred.
 */
export function planMeme(source: Size, options: Options, measure: Measure): MemeBox[] {
  const margin = pct(options.margin, Math.min(source.width, source.height));
  const width = Math.max(1, source.width - 2 * margin);
  const height = Math.max(1, pct(options.boxHeight, source.height));
  const maxSize = Math.max(1, Math.floor(pct(options.maxSize, source.width)));
  const minSize = Math.min(maxSize, Math.max(6, Math.floor(source.width * MIN_SHARE)));
  const fit = { minSize, maxSize, lineHeight: LINE_HEIGHT };
  const boxes: MemeBox[] = [];
  const slots = [
    ['top', options.top],
    ['middle', options.middle],
    ['bottom', options.bottom],
  ] as const;
  for (const [slot, raw] of slots) {
    const text = prepare(raw, options.uppercase);
    if (text.trim() === '') continue;
    const block = fitText(text, { width, height }, fit, measure);
    const y =
      slot === 'top'
        ? margin
        : slot === 'bottom'
          ? source.height - margin - block.height
          : (source.height - block.height) / 2;
    boxes.push({ slot, block, box: { x: margin, y, width } });
  }
  return boxes;
}

export function memeStyle(options: Options, fontSize: number): TextStyle {
  return {
    family: options.font,
    bold: options.font !== 'display',
    color: options.color,
    outline:
      options.outline > 0
        ? { width: pct(options.outline, fontSize), color: options.outlineColor }
        : undefined,
  };
}
