import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { STACKS, buildPairing, familiesOf, parseFontList, resolveStack } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = { ...defaultValues(fields) };

describe('STACKS', () => {
  it('ends every stack in a generic family matching its kind', () => {
    const generic = { serif: 'serif', sans: 'sans-serif', mono: 'monospace' } as const;
    for (const stack of Object.values(STACKS))
      expect(familiesOf(stack.css).at(-1)).toBe(generic[stack.kind]);
  });

  it('offers every stack as a choice, plus custom', () => {
    expect(fields.heading.options.map((option) => option.value).sort()).toEqual(
      [...Object.keys(STACKS), 'custom'].sort(),
    );
  });
});

describe('parseFontList', () => {
  it('quotes names and keeps generic families bare', () => {
    expect(parseFontList('Inter, Arial, sans-serif')).toEqual({
      css: '"Inter", "Arial", sans-serif',
      families: ['Inter', 'Arial', 'sans-serif'],
      kind: 'sans',
    });
  });

  it('adds a fallback when the list has no generic family', () => {
    expect(parseFontList('Source Serif 4').css).toBe('"Source Serif 4", sans-serif');
    expect(parseFontList('Fira Code', 'monospace').css).toBe('"Fira Code", monospace');
  });

  it('does not guess the kind of a list that names no generic family', () => {
    // The added fallback only says what renders when the font is missing, not what Georgia is.
    expect(parseFontList('Georgia').kind).toBe('unknown');
    expect(parseFontList('Fira Code', 'monospace').kind).toBe('unknown');
    expect(
      buildPairing({ ...base, heading: 'custom', headingCustom: 'Georgia', body: 'helvetica' })
        .advice,
    ).toContain('cannot tell');
  });

  it('reads quoted names, odd spacing and keywords in any case', () => {
    expect(parseFontList(` "Noto  Sans JP" , 'Hiragino Sans',SERIF `).css).toBe(
      '"Noto Sans JP", "Hiragino Sans", serif',
    );
    expect(parseFontList('ui-monospace').kind).toBe('mono');
  });

  it('accepts names in any script', () => {
    expect(parseFontList('游ゴシック, Noto Sans KR, Убунту').families).toEqual([
      '游ゴシック',
      'Noto Sans KR',
      'Убунту',
      'sans-serif',
    ]);
  });

  it('does not mistake prototype names for generic families', () => {
    expect(parseFontList('constructor').css).toBe('"constructor", sans-serif');
    expect(parseFontList('hasOwnProperty').css).toBe('"hasOwnProperty", sans-serif');
  });

  it('refuses anything that could escape the declaration', () => {
    for (const text of [
      'Arial; color: red',
      'Arial"}',
      'a{}',
      'Arial</style>',
      "Arial'",
      'url(x)',
      '"Arial',
      'Arial\\',
      '😀 Font',
    ])
      expect(() => parseFontList(text), text).toThrow('is not a font name this tool can use');
  });

  it('refuses an empty list and an overlong one', () => {
    expect(() => parseFontList('')).toThrow('Enter the name of a font installed on your device.');
    expect(() => parseFontList(' , ,')).toThrow('Enter the name of a font');
    expect(() => parseFontList(Array(13).fill('A').join(','))).toThrow('up to 12 fonts');
    expect(() => parseFontList('A'.repeat(101))).toThrow('is not a font name');
  });
});

describe('buildPairing', () => {
  it('pairs Georgia headings with system body text by default', () => {
    const pairing = buildPairing(base);
    expect(pairing.heading.css).toBe('Georgia, serif');
    expect(pairing.body.css).toBe('system-ui, sans-serif');
    expect(pairing.advice).toContain('classic pairing');
    expect(pairing.css).toContain('--font-heading: Georgia, serif;');
    expect(pairing.css).toContain('--font-body: system-ui, sans-serif;');
    expect(pairing.css).toContain('font-weight: 700;');
  });

  it('gives advice for each kind of pairing', () => {
    expect(buildPairing({ ...base, body: 'georgia' }).advice).toContain('One family for both');
    expect(buildPairing({ ...base, heading: 'times', body: 'palatino' }).advice).toContain(
      'same kind',
    );
    expect(buildPairing({ ...base, body: 'mono' }).advice).toContain('Monospace body text');
    expect(buildPairing({ ...base, heading: 'mono' }).advice).toContain('Monospace headings');
    expect(
      buildPairing({ ...base, heading: 'custom', headingCustom: 'Comic Neue, cursive' }).advice,
    ).toContain('cannot tell');
  });

  it('uses custom fonts and the chosen weight', () => {
    const pairing = buildPairing({
      ...base,
      heading: 'custom',
      headingCustom: 'Avenir Next',
      body: 'custom',
      bodyCustom: 'Charter, serif',
      weight: '600',
    });
    expect(pairing.css).toContain('--font-heading: "Avenir Next", sans-serif;');
    expect(pairing.css).toContain('--font-body: "Charter", serif;');
    expect(pairing.css).toContain('font-weight: 600;');
  });

  it('reports a bad custom name in words', () => {
    expect(() => buildPairing({ ...base, body: 'custom', bodyCustom: '' })).toThrow(
      'Enter the name of a font installed on your device.',
    );
  });

  it('ignores the custom text unless custom is chosen', () => {
    expect(resolveStack('verdana', 'not; valid').css).toBe('Verdana, Geneva, sans-serif');
  });
});
