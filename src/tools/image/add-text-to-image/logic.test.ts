import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { graphemes, type Measure } from '@/engines/image-text-layer';
import { fileName, fontSizeFor, LINE_HEIGHT, planText, textStyle, textSummary } from './logic';
import { fields, type Options } from './options';

const half: Measure = (text, size) => graphemes(text).length * size * 0.5;
const base: Options = defaultValues(fields);
const photo = { width: 1000, height: 800 };

describe('fontSizeFor', () => {
  it('is a share of the image width, in whole pixels, at least 1', () => {
    expect(fontSizeFor(photo, { size: 8 })).toBe(80);
    expect(fontSizeFor(photo, { size: 2.55 })).toBe(26);
    expect(fontSizeFor({ width: 10, height: 10 }, { size: 1 })).toBe(1);
    expect(fontSizeFor(photo, { size: Number.NaN })).toBe(1);
  });
});

describe('planText on the image', () => {
  it('keeps the picture size and places the block by the sliders inside the margin', () => {
    const options = { ...base, text: 'Hello', size: 10, x: 0, y: 100, margin: 5 };
    const plan = planText(photo, options, half);
    // 100 px text, 5 characters × 50 px = 250 px wide, 120 px tall; margin 5% of 800 = 40.
    expect(plan.width).toBe(1000);
    expect(plan.height).toBe(800);
    expect(plan.bar).toBeNull();
    expect(plan.block.lines).toEqual(['Hello']);
    expect(plan.box).toEqual({ x: 40, y: 800 - 40 - 120, width: 250 });
  });

  it('lets text taller than the space inside the margin run past the edges, as the FAQ says', () => {
    const plan = planText(photo, { ...base, text: 'a\nb\nc\nd', size: 40, y: 0, margin: 0 }, half);
    // 400 px text × 1.2 × 4 lines = 1920 px on an 800 px picture.
    expect(plan.box.y).toBe(0);
    expect(plan.box.y + plan.block.height).toBeGreaterThan(photo.height);
  });

  it('centres with 50/50', () => {
    const plan = planText(photo, { ...base, text: 'ab', size: 10, x: 50, y: 50 }, half);
    expect(plan.box.x).toBe(450);
    expect(plan.box.y).toBe(340);
  });

  it('wraps to the width between the margins', () => {
    const plan = planText(
      photo,
      { ...base, text: 'one two three four five six seven', size: 10, margin: 0 },
      half,
    );
    // 50 px per character, 1000 px holds 20 characters.
    expect(plan.block.lines).toEqual(['one two three four', 'five six seven']);
    expect(plan.block.height).toBeCloseTo(2 * 100 * LINE_HEIGHT, 9);
  });

  it('draws nothing for empty text and keeps the picture as it is', () => {
    const plan = planText(photo, { ...base, text: '   ' }, half);
    expect(plan.block.lines).toEqual([]);
    expect(plan.height).toBe(800);
  });
});

describe('planText with a caption bar', () => {
  it('adds a bar below sized to the text and padding', () => {
    const plan = planText(
      photo,
      { ...base, layout: 'below', text: 'Caption', size: 5, padding: 2 },
      half,
    );
    // 50 px text, one line = 60 px, padding 20 px each side → 100 px bar.
    expect(plan.height).toBe(900);
    expect(plan.imageY).toBe(0);
    expect(plan.bar).toEqual({ y: 800, height: 100 });
    expect(plan.box).toEqual({ x: 20, y: 820, width: 960 });
  });

  it('puts the bar above and moves the picture down', () => {
    const plan = planText(
      photo,
      { ...base, layout: 'above', text: 'Caption', size: 5, padding: 2 },
      half,
    );
    expect(plan.bar).toEqual({ y: 0, height: 100 });
    expect(plan.imageY).toBe(100);
    expect(plan.box.y).toBe(20);
  });

  it('grows with every wrapped line, including Unicode', () => {
    const text = '日本語のキャプション '.repeat(10);
    const plan = planText(photo, { ...base, layout: 'below', text, size: 5, padding: 0 }, half);
    expect(plan.block.lines.length).toBeGreaterThan(1);
    expect(plan.bar?.height).toBe(Math.ceil(plan.block.lines.length * 50 * LINE_HEIGHT));
  });

  it('adds no bar when there is no text', () => {
    const plan = planText(photo, { ...base, layout: 'below', text: '' }, half);
    expect(plan.bar).toBeNull();
    expect(plan.height).toBe(800);
  });

  it('copes with the largest text allowed on a tiny picture', () => {
    const plan = planText(
      { width: 1, height: 1 },
      { ...base, layout: 'below', text: 'x'.repeat(2000), size: 40, padding: 20 },
      half,
    );
    expect(plan.block.lines).toHaveLength(1000);
    expect(Number.isFinite(plan.height)).toBe(true);
  });
});

describe('textStyle', () => {
  it('scales the outline and shadow with the text size', () => {
    const style = textStyle({ ...base, outline: 10, shadow: true, opacity: 50 }, 100);
    expect(style.outline).toEqual({ width: 10, color: '#000000' });
    expect(style.shadow?.blur).toBe(15);
    expect(style.opacity).toBe(0.5);
    expect(style.family).toBe('sans');
  });

  it('has no outline at 0 and no shadow when off', () => {
    const style = textStyle({ ...base, outline: 0, shadow: false }, 100);
    expect(style.outline).toBeUndefined();
    expect(style.shadow).toBeUndefined();
  });
});

describe('fileName and textSummary', () => {
  it('names the download by layout', () => {
    expect(fileName({ layout: 'overlay' })).toBe('image-with-text');
    expect(fileName({ layout: 'below' })).toBe('image-captioned');
  });

  it('summarises the first line and shortens it by characters', () => {
    expect(textSummary('  First line\nsecond')).toBe('First line');
    expect(textSummary('😀'.repeat(70), 10)).toBe(`${'😀'.repeat(9)}…`);
    expect(textSummary('')).toBe('');
  });
});
