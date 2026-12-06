import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { fitCaption, pageSpec, sheetName, sheetPlan, thumbRect } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

/** One unit per code point: a stand-in for measureText that tests can reason about. */
const byCodePoint = (text: string) => Array.from(text).length;

describe('pageSpec', () => {
  it('gives A4 and Letter at 150 pixels per inch and in points', () => {
    expect(pageSpec('a4-portrait').px).toEqual({ width: 1240, height: 1754 });
    expect(pageSpec('letter-portrait').px).toEqual({ width: 1275, height: 1650 });
    expect(pageSpec('letter-landscape')).toEqual({
      px: { width: 1650, height: 1275 },
      pt: { width: 792, height: 612 },
    });
    const a4 = pageSpec('a4-landscape').pt;
    expect(a4.width).toBeCloseTo(841.89, 2);
    expect(a4.height).toBeCloseTo(595.28, 2);
  });
});

describe('sheetPlan', () => {
  it('fits 20 captioned images on an A4 page in four columns', () => {
    const plan = sheetPlan(20, base);
    expect(plan).toMatchObject({ pages: 1, columns: 4, rows: 5, perPage: 20 });
    expect(plan.cells[0]!.caption).not.toBeNull();
  });

  it('spreads 300 images over pages and drops captions when asked', () => {
    const plan = sheetPlan(300, { ...base, captions: false, columns: 10 });
    expect(plan.cells[0]!.caption).toBeNull();
    expect(plan.pages).toBe(Math.ceil(300 / plan.perPage));
    expect(plan.cells[299]!.page).toBe(plan.pages - 1);
  });

  it('uses one column for a single large thumbnail per row', () => {
    const plan = sheetPlan(2, { ...base, columns: 1, page: 'a4-landscape' });
    expect(plan.rows).toBe(1);
    expect(plan.pages).toBe(2);
  });
});

describe('fitCaption', () => {
  it('keeps a caption that fits, collapsing whitespace', () => {
    expect(fitCaption('  beach   day.jpg ', 20, byCodePoint)).toBe('beach day.jpg');
    expect(fitCaption('', 10, byCodePoint)).toBe('');
  });

  it('cuts with an ellipsis at the widest fitting point', () => {
    expect(fitCaption('IMG_20260714_183015.jpg', 10, byCodePoint)).toBe('IMG_20260…');
    expect(fitCaption('a b c d e', 4, byCodePoint)).toBe('a b…');
  });

  it('never splits an emoji or an accented letter', () => {
    const family = '👨‍👩‍👧';
    const cut = fitCaption(`${family}${family}${family}`, 9, byCodePoint);
    expect(cut).toBe(`${family}…`);
    expect(fitCaption('éééé', 4, byCodePoint)).toBe('é…');
  });

  it('gives up cleanly when not even one character fits', () => {
    expect(fitCaption('wide', 0, byCodePoint)).toBe('');
  });
});

describe('thumbRect', () => {
  const box = { x: 100, y: 200, width: 265, height: 265 };

  it('centres a small picture at its own size', () => {
    expect(thumbRect({ width: 64, height: 32 }, box)).toEqual({
      x: 200,
      y: 316,
      width: 64,
      height: 32,
    });
  });

  it('shrinks a large picture to fit, keeping its proportions', () => {
    expect(thumbRect({ width: 4000, height: 3000 }, box)).toEqual({
      x: 100,
      y: 200 + 33,
      width: 265,
      height: 199,
    });
    expect(thumbRect({ width: 1080, height: 1920 }, box)).toMatchObject({
      height: 265,
      width: 149,
    });
  });
});

describe('sheetName', () => {
  it('names one file, or numbered PNG pages', () => {
    expect(sheetName('pdf', 0, 3)).toBe('contact-sheet.pdf');
    expect(sheetName('png', 0, 1)).toBe('contact-sheet.png');
    expect(sheetName('png', 1, 3)).toBe('contact-sheet-2.png');
    expect(sheetName('png', 4, 12)).toBe('contact-sheet-05.png');
  });
});
