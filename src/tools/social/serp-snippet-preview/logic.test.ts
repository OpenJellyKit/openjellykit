import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import {
  breadcrumb,
  calculate,
  DESCRIPTION_FONT,
  fitText,
  graphemes,
  snippet,
  TITLE_FONT,
  type Measure,
} from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

/** A monospace stand-in: every code point is 10 px wide at 20 px and 7 px at 14 px. */
const mono: Measure = (text, font) => Array.from(text).length * (font.startsWith('20px') ? 10 : 7);
const inputs = (over: Partial<Inputs> = {}): Inputs => ({ ...defaultValues(fields), ...over });

describe('fitText', () => {
  it('leaves a text that fits alone, including exactly at the limit', () => {
    expect(fitText('abcde', 50, TITLE_FONT, mono)).toEqual({
      shown: 'abcde',
      cut: false,
      width: 50,
      shownChars: 5,
      totalChars: 5,
    });
  });

  it('cuts to the longest start that fits with the ellipsis', () => {
    // 10 px a character, 100 px: 6 characters plus " ..." (4) is 100 px.
    const fit = fitText('abcdefghijkl', 100, TITLE_FONT, mono);
    expect(fit.shown).toBe('abcdef ...');
    expect(mono(fit.shown, TITLE_FONT)).toBeLessThanOrEqual(100);
    expect(fit).toMatchObject({ cut: true, width: 120, shownChars: 6, totalChars: 12 });
  });

  it('backs off to a nearby space rather than cutting a word', () => {
    const fit = fitText('one two three four', 140, TITLE_FONT, mono);
    // 10 characters fit ("one two th"); the space after "two" is near enough.
    expect(fit.shown).toBe('one two ...');
    expect(fit.shownChars).toBe(7);
  });

  it('never splits an emoji or an accented letter', () => {
    const text = '👩‍👩‍👧'.repeat(7);
    const width: Measure = (value) => graphemes(value).length * 10;
    const fit = fitText(text, 60, TITLE_FONT, width);
    expect(fit.shown).toBe('👩‍👩‍👧👩‍👩‍👧 ...');
    expect(graphemes('éclair')).toHaveLength(6);
  });

  it('copes with a limit too narrow for anything but the ellipsis', () => {
    expect(fitText('abcdef', 40, TITLE_FONT, mono)).toMatchObject({ shown: '...', shownChars: 0 });
  });

  it('measures a long text with few calls', () => {
    let calls = 0;
    const counting: Measure = (text, font) => {
      calls += 1;
      return mono(text, font);
    };
    fitText('x'.repeat(1000), 600, TITLE_FONT, counting);
    expect(calls).toBeLessThan(15);
  });
});

describe('breadcrumb', () => {
  it('turns an address into a trail', () => {
    expect(breadcrumb('https://example.com/shop/mugs/')).toBe('example.com › shop › mugs');
    expect(breadcrumb('example.com/a%20b')).toBe('example.com › a b');
    expect(breadcrumb('https://bücher.example/%E0%A4')).toBe('xn--bcher-kva.example › %E0%A4');
    expect(breadcrumb('')).toBe(s.example);
    expect(breadcrumb('http://')).toBe('http://');
  });
});

describe('snippet and calculate', () => {
  it('uses the right fonts for title and description', () => {
    const fonts: string[] = [];
    snippet(inputs({ title: 'T', description: 'D' }), (text, font) => {
      fonts.push(font);
      return 1;
    });
    expect(fonts).toEqual([TITLE_FONT, DESCRIPTION_FONT]);
  });

  it('reports widths and a clean bill when everything fits', () => {
    const readout = calculate(inputs({ title: 'Short', description: 'Brief' }), mono);
    expect(readout.summary).toEqual({ tone: 'ok', text: s.fits });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      s.ofLimit(50, 600),
      s.ofLimit(35, 920),
    ]);
  });

  it('warns about each part that is cut', () => {
    const readout = calculate(
      inputs({ title: 'word '.repeat(20), description: 'x'.repeat(200), titleWidth: 200 }),
      mono,
    );
    expect(readout.summary?.tone).toBe('warn');
    const notes = readout.sections.flatMap((section) =>
      section.kind === 'note' ? [section.text] : [],
    );
    expect(notes).toContain(s.titleCut(14, 99));
    expect(notes).toContain(s.descriptionCut(127, 200));
  });

  it('notes a missing description and collapses whitespace', () => {
    const result = snippet(inputs({ title: '  a\n\tb  ', description: '   ' }), mono);
    expect(result.title.shown).toBe('a b');
    expect(result.description).toBeNull();
    const readout = calculate(inputs({ description: '' }), mono);
    expect(readout.sections.some((x) => x.kind === 'note' && x.text === s.noDescription)).toBe(
      true,
    );
  });

  it('refuses an empty title', () => {
    expect(() => snippet(inputs({ title: ' ' }), mono)).toThrow(new ToolError(s.noTitle));
  });
});
