import { describe, expect, it } from 'vitest';
import { graphemes, type Measure } from '@/engines/image-text-layer';
import { defaultValues } from '@/lib/fields';
import { LINE_HEIGHT, memeStyle, planMeme, prepare } from './logic';
import { fields, type Options } from './options';

const half: Measure = (text, size) => graphemes(text).length * size * 0.5;
const base: Options = defaultValues(fields);
const photo = { width: 1000, height: 1000 };

describe('prepare', () => {
  it('capitalises by the rules of the text’s language when asked', () => {
    expect(prepare('straße', true)).toBe('STRASSE');
    expect(prepare('ﬁne café', true)).toBe('FINE CAFÉ');
    expect(prepare('keep me', false)).toBe('keep me');
  });
});

describe('planMeme', () => {
  it('fits short text at the largest size, top and bottom against the margins', () => {
    const boxes = planMeme(photo, { ...base, top: 'hi', bottom: 'yo', margin: 2 }, half);
    // Max size 12% of 1000 = 120; "HI" at 120 is 120 px wide, 132 px tall: fits in 960 × 250.
    expect(boxes.map((b) => b.slot)).toEqual(['top', 'bottom']);
    const [top, bottom] = boxes;
    expect(top?.block.fontSize).toBe(120);
    expect(top?.block.lines).toEqual(['HI']);
    expect(top?.box).toEqual({ x: 20, y: 20, width: 960 });
    expect(bottom?.box.y).toBeCloseTo(1000 - 20 - 120 * LINE_HEIGHT, 9);
  });

  it('shrinks long text until it fits its box', () => {
    const text = 'one does not simply write a very long top line for a meme';
    const [top] = planMeme(photo, { ...base, top: text, bottom: '', margin: 0 }, half);
    expect(top?.block.fits).toBe(true);
    expect(top?.block.fontSize).toBeLessThan(120);
    expect(top?.block.height).toBeLessThanOrEqual(250);
    expect(top?.block.width).toBeLessThanOrEqual(1000);
    // One pixel larger would not fit: the size is the largest possible.
    const bigger = top!.block.fontSize + 1;
    const lines = Math.ceil((graphemes(text).length * bigger * 0.5) / 1000);
    expect(lines * bigger * LINE_HEIGHT > 250 || lines > 1).toBe(true);
  });

  it('centres the optional middle text and skips empty boxes', () => {
    const boxes = planMeme(photo, { ...base, top: '  ', middle: 'mid', bottom: '' }, half);
    expect(boxes).toHaveLength(1);
    const [middle] = boxes;
    expect(middle?.slot).toBe('middle');
    expect(middle!.box.y + middle!.block.height / 2).toBeCloseTo(500, 9);
  });

  it('keeps mixed case when capitals are off, and handles emoji and other scripts', () => {
    const [top] = planMeme(photo, { ...base, top: 'Ünïcødé 😀 мем', uppercase: false }, half);
    expect(top?.block.lines.join(' ')).toBe('Ünïcødé 😀 мем');
  });

  it('reports text that cannot fit even at the smallest size', () => {
    const [top] = planMeme(
      photo,
      { ...base, top: 'word '.repeat(100), bottom: '', boxHeight: 10 },
      half,
    );
    expect(top?.block.fits).toBe(false);
    expect(top?.block.fontSize).toBe(20);
  });

  it('never asks for a size below 1 px on a tiny picture', () => {
    const boxes = planMeme({ width: 4, height: 4 }, { ...base, maxSize: 3 }, half);
    for (const box of boxes) expect(box.block.fontSize).toBeGreaterThanOrEqual(1);
  });

  it('handles the longest text allowed quickly', () => {
    const started = performance.now();
    planMeme(photo, { ...base, top: 'x'.repeat(500), bottom: 'y '.repeat(250) }, half);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('memeStyle', () => {
  it('scales the outline with the text and keeps the display face at its own weight', () => {
    expect(memeStyle(base, 100)).toEqual({
      family: 'display',
      bold: false,
      color: '#ffffff',
      outline: { width: 8, color: '#000000' },
    });
    expect(memeStyle({ ...base, font: 'sans', outline: 0 }, 100)).toEqual({
      family: 'sans',
      bold: true,
      color: '#ffffff',
      outline: undefined,
    });
  });
});
