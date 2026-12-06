import { describe as group, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  CHARACTERS,
  MAX_COUNT,
  blankText,
  codePointLabel,
  describe,
  htmlReference,
  jsEscape,
  type CharacterId,
} from './logic';
import { fields } from './options';

const ids = Object.keys(CHARACTERS) as CharacterId[];

group('blankText', () => {
  it('gives the known code points', () => {
    expect(blankText({ character: 'hangul-filler', count: 1 })).toBe('ㅤ');
    expect(blankText({ character: 'braille-blank', count: 1 })).toBe('⠀');
    expect(blankText({ character: 'zero-width-space', count: 1 })).toBe('​');
    expect(blankText({ character: 'ideographic-space', count: 1 })).toBe('　');
    expect(blankText({ character: 'combining-grapheme-joiner', count: 1 })).toBe('͏');
  });

  it('repeats the character', () => {
    expect(blankText({ character: 'em-space', count: 3 })).toBe('   ');
  });

  it('keeps the count between 1 and the maximum, rounded', () => {
    expect(Array.from(blankText({ character: 'hangul-filler', count: 0 }))).toHaveLength(1);
    expect(Array.from(blankText({ character: 'hangul-filler', count: -5 }))).toHaveLength(1);
    expect(Array.from(blankText({ character: 'hangul-filler', count: 2.6 }))).toHaveLength(3);
    expect(Array.from(blankText({ character: 'hangul-filler', count: NaN }))).toHaveLength(1);
    expect(Array.from(blankText({ character: 'hangul-filler', count: 1e9 }))).toHaveLength(
      MAX_COUNT,
    );
  });

  it('refuses a character that is not in the list, including prototype keys', () => {
    for (const bad of ['nope', '__proto__', 'toString', 'constructor']) {
      expect(() => blankText({ character: bad as CharacterId, count: 1 })).toThrow(ToolError);
      expect(() => blankText({ character: bad as CharacterId, count: 1 })).toThrow(
        'Choose a character from the list.',
      );
    }
  });

  it('offers every character as an option and no other', () => {
    expect(fields.character.options.map((o) => o.value).sort()).toEqual([...ids].sort());
  });
});

group('the character table', () => {
  it('marks whitespace exactly as the Unicode White_Space property does', () => {
    for (const id of ids) {
      const c = CHARACTERS[id];
      const char = String.fromCodePoint(c.codePoint);
      expect({ id, whitespace: /^\s$/u.test(char) }).toEqual({ id, whitespace: c.whitespace });
      expect(char.trim() === '').toBe(c.whitespace);
    }
  });

  it('has the general categories the Unicode database gives them', () => {
    const category = (id: CharacterId) => {
      const char = String.fromCodePoint(CHARACTERS[id].codePoint);
      for (const cat of ['Lo', 'So', 'Cf', 'Mn', 'Zs']) {
        if (new RegExp(`^\\p{${cat}}$`, 'u').test(char)) return cat;
      }
      return '?';
    };
    expect(category('hangul-filler')).toBe('Lo');
    expect(category('halfwidth-hangul-filler')).toBe('Lo');
    expect(category('braille-blank')).toBe('So');
    expect(category('zero-width-space')).toBe('Cf');
    expect(category('word-joiner')).toBe('Cf');
    expect(category('combining-grapheme-joiner')).toBe('Mn');
    for (const id of ids.filter((id) => CHARACTERS[id].whitespace)) {
      expect(category(id)).toBe('Zs');
    }
  });

  it('has unique code points', () => {
    const points = ids.map((id) => CHARACTERS[id].codePoint);
    expect(new Set(points).size).toBe(points.length);
  });
});

group('formats', () => {
  it('writes code points, HTML references and escapes', () => {
    expect(codePointLabel(0x3164)).toBe('U+3164');
    expect(codePointLabel(0xa0)).toBe('U+00A0');
    expect(htmlReference(0x2800)).toBe('&#x2800;');
    expect(jsEscape(0x200b)).toBe('\\u200B');
    expect(JSON.parse(`"${jsEscape(0xffa0)}"`)).toBe('ﾠ');
  });
});

group('describe', () => {
  it('reports the chosen character, its length and every other one', () => {
    const value = blankText({ character: 'braille-blank', count: 4 });
    const readout = describe(value, { character: 'braille-blank' });
    const rows = readout.sections[0];
    expect(rows?.kind).toBe('rows');
    if (rows?.kind !== 'rows') return;
    expect(rows.rows.find((r) => r.label === 'Code point')?.value).toBe('U+2800');
    expect(rows.rows.find((r) => r.label === 'Length')?.value).toBe('4 characters');
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' ? table.rows.length : 0).toBe(ids.length);
  });
});
