import { describe, expect, it } from 'vitest';
import { contrastRatio, parseCssColor, toHex } from '@/engines/css-color';
import type { ReadoutRow, ReadoutSection } from '@/lib/readout';
import { contrastReadout, formatRatio, measure, nearestPassing, previewColors } from './logic';

function rows(sections: ReadoutSection[], title: string): ReadoutRow[] {
  const section = sections.find((item) => item.kind === 'rows' && item.title === title);
  return section && section.kind === 'rows' ? section.rows : [];
}

const grades = (text: string, background: string) =>
  rows(contrastReadout({ text, background }).sections, 'WCAG 2 levels').map((row) => [
    row.label,
    row.value,
  ]);

describe('measure', () => {
  it('gives the reference ratios', () => {
    expect(measure({ text: '#000', background: '#fff' }).ratio).toBeCloseTo(21, 6);
    expect(measure({ text: '#fff', background: '#fff' }).ratio).toBe(1);
    expect(measure({ text: '#767676', background: 'white' }).ratio).toBeCloseTo(4.542, 3);
  });

  it('paints translucent text over the background', () => {
    // 50% black on white is a grey of 127.5, between #7f7f7f and #808080.
    const pair = measure({ text: 'rgb(0 0 0 / 0.5)', background: '#fff' });
    expect(toHex(pair.text)).toBe('#808080');
    expect(pair.ratio).toBeCloseTo(3.98, 2);
  });

  it('measures a translucent background over white', () => {
    const pair = measure({ text: '#fff', background: 'rgb(0 0 0 / 0)' });
    expect(pair.ratio).toBe(1);
    expect(pair.backgroundAlpha).toBe(0);
  });

  it('names the field that is wrong', () => {
    expect(() => measure({ text: '', background: '#fff' })).toThrow('Enter a text color.');
    expect(() => measure({ text: '#000', background: '  ' })).toThrow('Enter a background color.');
    expect(() => measure({ text: 'nope', background: '#fff' })).toThrow(
      'Text color: “nope” is not a color this tool recognises.',
    );
    expect(() => measure({ text: '#000', background: '😀' })).toThrow(/^Background color: /);
  });
});

describe('formatRatio', () => {
  it('cuts rather than rounds, so a failing ratio never reads as passing', () => {
    expect(formatRatio(4.4999)).toBe('4.49');
    expect(formatRatio(4.5)).toBe('4.50');
    expect(formatRatio(21)).toBe('21.00');
    expect(formatRatio(1)).toBe('1.00');
  });
});

describe('contrastReadout', () => {
  it('grades #767676 on white: AA passes, AAA fails', () => {
    expect(grades('#767676', '#ffffff')).toEqual([
      ['Normal text, AA', 'Pass'],
      ['Normal text, AAA', 'Fail'],
      ['Large text, AA', 'Pass'],
      ['Large text, AAA', 'Pass'],
      ['Interface parts and graphics', 'Pass'],
    ]);
  });

  it('grades #777777 on white as large text only', () => {
    const readout = contrastReadout({ text: '#777777', background: '#ffffff' });
    expect(readout.summary).toEqual({
      tone: 'warn',
      text: 'Contrast 4.47 : 1. Passes AA for large text and interface parts only.',
    });
  });

  it('grades every boundary exactly', () => {
    expect(grades('#000', '#000').every(([, value]) => value === 'Fail')).toBe(true);
    expect(grades('#000', '#fff').every(([, value]) => value === 'Pass')).toBe(true);
  });

  it('offers no suggestions when AAA already passes', () => {
    const readout = contrastReadout({ text: '#000', background: '#fff' });
    expect(
      readout.sections.some((section) => section.kind === 'note' && section.tone === 'ok'),
    ).toBe(true);
    expect(rows(readout.sections, 'Nearest passing colors')).toEqual([]);
  });

  it('suggests passing colors that really pass, for AA and AAA', () => {
    const readout = contrastReadout({ text: '#3b82f6', background: '#ffffff' });
    const suggested = rows(readout.sections, 'Nearest passing colors');
    expect(suggested.map((row) => row.label)).toEqual([
      'Text color for AA',
      'Background for AA',
      'Text color for AAA',
      'Background for AAA',
    ]);
    const textAa = suggested[0]!.value;
    expect(contrastRatio(parseCssColor(textAa), parseCssColor('#fff'))).toBeGreaterThanOrEqual(4.5);
    const textAaa = suggested[2]!.value;
    expect(contrastRatio(parseCssColor(textAaa), parseCssColor('#fff'))).toBeGreaterThanOrEqual(7);
    // White cannot get lighter, so the background has to go dark for AA; even
    // black reaches only 5.6 : 1 against this blue, so AAA is out of reach.
    const backgroundAa = suggested[1]!.value;
    expect(
      contrastRatio(parseCssColor(backgroundAa), parseCssColor('#3b82f6')),
    ).toBeGreaterThanOrEqual(4.5);
    expect(suggested[3]!.value).toBe('Not reachable');
  });

  it('notes translucency', () => {
    const readout = contrastReadout({ text: '#0008', background: '#fff8' });
    const notes = readout.sections.filter((section) => section.kind === 'note');
    expect(notes.length).toBe(3);
  });
});

describe('nearestPassing', () => {
  const white = { r: 1, g: 1, b: 1 };

  it('returns the color itself when it already passes', () => {
    const black = { r: 0, g: 0, b: 0 };
    expect(nearestPassing(black, white, 4.5)).toBe(black);
  });

  it('finds the lightest passing grey on white, which is #767676', () => {
    const grey = parseCssColor('#aaaaaa');
    expect(toHex(nearestPassing(grey, white, 4.5)!)).toBe('#767676');
  });

  it('keeps the hue of a saturated color', () => {
    const start = parseCssColor('#ff6b6b');
    const out = nearestPassing(start, white, 4.5)!;
    expect(out.r).toBeGreaterThan(out.g);
    expect(out.r).toBeGreaterThan(out.b);
  });

  it('goes lighter against a dark background', () => {
    const navy = parseCssColor('#0a1a3a');
    const out = nearestPassing(parseCssColor('#335577'), navy, 7)!;
    expect(contrastRatio(out, navy)).toBeGreaterThanOrEqual(7);
    expect(out.r + out.g + out.b).toBeGreaterThan(1);
  });

  it('returns null when 21 : 1 is asked of anything but black and white', () => {
    expect(nearestPassing(parseCssColor('#808080'), parseCssColor('#808080'), 21)).toBeNull();
  });
});

describe('previewColors', () => {
  it('gives painted hex colors, or null for bad input', () => {
    expect(previewColors({ text: 'red', background: 'black' })).toEqual({
      text: '#ff0000',
      background: '#000000',
    });
    expect(previewColors({ text: '', background: '#fff' })).toBeNull();
  });

  it('supports extended named colors and CSS Color 4 syntax when the fallback parser is provided', () => {
    expect(previewColors({ text: 'rebeccapurple', background: 'coral' }, parseCssColor)).toEqual({
      text: '#663399',
      background: '#ff7f50',
    });
    expect(
      measure({ text: 'lab(50% 40 30)', background: '#ffffff' }, parseCssColor).ratio,
    ).toBeGreaterThan(3);
  });
});
