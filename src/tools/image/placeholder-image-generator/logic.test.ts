import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  canvasFont,
  checkedSize,
  fileStem,
  labelFontSize,
  placeholderLabel,
  placeholderSvg,
  shrinkToWidth,
} from './logic';
import { fields } from './options';

const defaults = defaultValues(fields);

describe('checkedSize', () => {
  it('accepts 1 to 4096 and rounds to whole pixels', () => {
    expect(checkedSize(1, 4096)).toEqual({ width: 1, height: 4096 });
    expect(checkedSize(99.6, 100.4)).toEqual({ width: 100, height: 100 });
  });
  it('refuses zero, negatives, over 4096 and non-numbers', () => {
    const message = 'Width and height must be whole numbers of pixels from 1 to 4096.';
    expect(() => checkedSize(0, 10)).toThrow(message);
    expect(() => checkedSize(10, -3)).toThrow(message);
    expect(() => checkedSize(4097, 10)).toThrow(message);
    expect(() => checkedSize(Number.NaN, 10)).toThrow(message);
    expect(() => checkedSize(Number.POSITIVE_INFINITY, 10)).toThrow(message);
  });
});

describe('placeholderLabel', () => {
  it('shows the size when the label is empty or blank', () => {
    expect(placeholderLabel('', 1200, 630)).toBe('1200 × 630');
    expect(placeholderLabel('   ', 1, 1)).toBe('1 × 1');
  });
  it('keeps typed text, trimmed', () => {
    expect(placeholderLabel('  Hero ', 1, 1)).toBe('Hero');
    expect(placeholderLabel('写真 📷', 1, 1)).toBe('写真 📷');
  });
});

describe('labelFontSize', () => {
  it('is limited by the width for a long label', () => {
    // 10 characters across 600 px: 540 / (10 × 0.6) = 90; the height allows 300.
    expect(labelFontSize('abcdefghij', 600, 1000)).toBeCloseTo(90);
  });
  it('is limited by the height for a short label', () => {
    expect(labelFontSize('A', 1000, 100)).toBeCloseTo(30);
  });
  it('applies the scale and never goes under one pixel', () => {
    expect(labelFontSize('A', 1000, 100, 50)).toBeCloseTo(15);
    expect(labelFontSize('a'.repeat(80), 1, 1)).toBe(1);
  });
  it('counts an emoji as one character', () => {
    expect(labelFontSize('👩‍👩‍👧', 600, 1000)).toBe(labelFontSize('a', 600, 1000));
  });
  // The SVG is never measured, so this size alone must keep its label inside the image.
  it('never lets a larger text size push the label past the width', () => {
    // 1080 / (11 × 0.6) ≈ 163.6; 200% of it would run off a 1200 px image.
    expect(labelFontSize('Hello World', 1200, 630, 200)).toBeCloseTo(1080 / 6.6);
  });
  it('allows a full em for wide characters such as CJK', () => {
    // Seven full-width characters across 1080 px: at most 1080 / 7.
    expect(labelFontSize('日本語テキスト', 1200, 630)).toBeCloseTo(1080 / 7);
  });
});

describe('shrinkToWidth', () => {
  it('shrinks text that overflows 90% of the width', () => {
    expect(shrinkToWidth(100, 1800, 1000)).toBe(50);
  });
  it('leaves text that fits', () => {
    expect(shrinkToWidth(100, 900, 1000)).toBe(100);
    expect(shrinkToWidth(100, 0, 1000)).toBe(100);
  });
});

describe('placeholderSvg', () => {
  it('draws the default placeholder', () => {
    const svg = placeholderSvg(defaults);
    expect(svg).toContain('width="1200" height="630" viewBox="0 0 1200 630"');
    expect(svg).toContain('fill="#d4d9e0"');
    expect(svg).toContain('>1200 × 630</text>');
    expect(svg).not.toContain('stroke=');
  });

  it('escapes the label and strips characters XML cannot hold', () => {
    const svg = placeholderSvg({ ...defaults, label: '<b>"Tom" & \'Jerry\'</b>\u0001' });
    expect(svg).toContain('&lt;b&gt;&quot;Tom&quot; &amp; &apos;Jerry&apos;&lt;/b&gt;</text>');
    expect(svg).not.toContain('\u0001');
    expect(svg).not.toContain('<b>');
  });

  it('is well-formed XML, whatever the label', async () => {
    const { XMLValidator } = await import('fast-xml-parser');
    for (const label of ['a & b < c', ']]>', '\u0000\u001f', '&amp;', '👩‍💻 ünï']) {
      expect(XMLValidator.validate(placeholderSvg({ ...defaults, label }))).toBe(true);
    }
  });

  it('adds an outline inside the edges', () => {
    const svg = placeholderSvg({ ...defaults, width: 10, height: 20, border: true });
    expect(svg).toContain(
      '<rect x="0.5" y="0.5" width="9" height="19" fill="none" stroke="#4a5361"/>',
    );
  });

  it('works at both extremes of size', () => {
    expect(placeholderSvg({ ...defaults, width: 1, height: 1 })).toContain('font-size="1"');
    expect(placeholderSvg({ ...defaults, width: 4096, height: 4096 })).toContain('4096 × 4096');
  });

  it('refuses a size out of range', () => {
    expect(() => placeholderSvg({ ...defaults, width: 5000 })).toThrow('from 1 to 4096');
  });
});

describe('names and fonts', () => {
  it('names the download after the size', () => {
    expect(fileStem(300, 250)).toBe('placeholder-300x250');
  });
  it('writes a canvas font shorthand', () => {
    expect(canvasFont(12.345)).toMatch(/^12\.35px ui-sans-serif/);
  });
});
