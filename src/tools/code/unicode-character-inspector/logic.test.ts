import { beforeAll, describe, expect, it } from 'vitest';
import type { Readout, ReadoutSection } from '@/lib/readout';
import {
  analyse,
  approximateGraphemes,
  buildReadout,
  escapesFor,
  inspectCharacters,
  loadUnicodeData,
  MAX_ROWS,
  utf16Units,
  utf8Bytes,
  type Options,
  type UnicodeData,
} from './logic';
import { asciiLookalike } from './lookalikes';
import { s } from './strings';

let data: UnicodeData;
beforeAll(async () => {
  data = await loadUnicodeData();
});

const view = (name: Options['view']): Options => ({ view: name });

function tableOf(readout: Readout) {
  const found = readout.sections.find((part) => part.kind === 'table');
  if (!found || found.kind !== 'table') throw new Error('no table');
  return found;
}

function notes(readout: Readout): { tone: string; text: string }[] {
  return readout.sections.flatMap((part: ReadoutSection) =>
    part.kind === 'note' ? [{ tone: part.tone, text: part.text }] : [],
  );
}

function stats(readout: Readout): string[] {
  const found = readout.sections.find((part) => part.kind === 'stats');
  return found?.kind === 'stats' ? found.stats.map((stat) => stat.value) : [];
}

async function run(text: string, name: Options['view'] = 'characters') {
  return inspectCharacters(text, view(name));
}

describe('known answers', () => {
  it('describes a plain Latin letter', async () => {
    const readout = await run('A');
    expect(tableOf(readout).rows).toEqual([
      [
        '1',
        'A',
        'U+0041',
        'LATIN CAPITAL LETTER A',
        'Uppercase letter (Lu)',
        'Latin',
        'Basic Latin',
        '',
      ],
    ]);
    expect(readout.summary).toEqual({ tone: 'ok', text: s.summaryClean(1, 1) });
    expect(stats(readout)).toEqual(['1', '1', '1', '1']);
  });

  it('encodes an astral emoji in every form', async () => {
    const readout = await run('😀', 'encodings');
    expect(tableOf(readout).rows).toEqual([
      ['1', '😀', 'U+1F600', 'F0 9F 98 80', 'D83D DE00', '0001F600'],
    ]);
    expect(stats(readout)).toEqual(['1', '1', '2', '4']);
  });

  it('matches TextEncoder for every UTF-8 length boundary', () => {
    for (const cp of [0, 0x7f, 0x80, 0x7ff, 0x800, 0xffff, 0x10000, 0x10ffff, 0xe9, 0x20ac]) {
      expect(utf8Bytes(cp)).toEqual(Array.from(new TextEncoder().encode(String.fromCodePoint(cp))));
    }
    expect(utf16Units(0x1f600)).toEqual([0xd83d, 0xde00]);
    expect(utf16Units(0x41)).toEqual([0x41]);
  });

  it('writes escapes that their languages read back as the same character', () => {
    expect(escapesFor(0x1f600)).toEqual({
      html: '&#x1F600;',
      javascript: '\\u{1F600}',
      css: '\\01F600',
      python: '\\U0001f600',
    });
    expect(escapesFor(0xe9)).toEqual({
      html: '&#xE9;',
      javascript: '\\u00E9',
      css: '\\0000E9',
      python: '\\u00e9',
    });
    expect(escapesFor(0x26).html).toBe('&amp;');
    expect(escapesFor(0xa0).html).toBe('&nbsp;');
    expect(JSON.parse(`"${escapesFor(0xe9).javascript}"`)).toBe('é');
  });

  it('shows a combining mark on a dotted circle and keeps it in one grapheme', async () => {
    const readout = await run('é');
    expect(tableOf(readout).rows.map((row) => [row[1], row[3], row[7]])).toEqual([
      ['e', 'LATIN SMALL LETTER E', ''],
      ['◌́', 'COMBINING ACUTE ACCENT', s.noteCombining],
    ]);
    expect(stats(readout)).toEqual(['1', '2', '2', '3']);
    const graphemes = tableOf(await run('é', 'graphemes'));
    expect(graphemes.rows).toEqual([
      ['1', 'é', 'U+0065 U+0301', 'LATIN SMALL LETTER E + COMBINING ACUTE ACCENT'],
    ]);
  });

  it('names Hangul syllables and CJK ideographs', async () => {
    const rows = tableOf(await run('가一')).rows;
    expect(rows.map((row) => row[3])).toEqual(['HANGUL SYLLABLE GA', 'CJK UNIFIED IDEOGRAPH-4E00']);
    expect(rows.map((row) => row[5])).toEqual(['Hangul', 'Han']);
  });
});

describe('emoji sequences', () => {
  it('takes a ZWJ family apart without calling its joiners hidden', async () => {
    const family = '👨‍👩‍👧';
    const readout = await run(family);
    expect(stats(readout)).toEqual(['1', '5', '8', '18']);
    expect(readout.summary?.tone).toBe('ok');
    const zwj = tableOf(readout).rows[1]!;
    expect(zwj[3]).toBe('ZERO WIDTH JOINER');
    expect(zwj[7]).toBe(s.noteJoinerInSequence);
    expect(tableOf(await run(family, 'graphemes')).rows[0]![1]).toBe(family);
  });

  it('keeps a flag and an emoji with a presentation selector together', async () => {
    const readout = await run('🇺🇸❤️');
    expect(stats(readout).slice(0, 2)).toEqual(['2', '4']);
    expect(readout.summary?.tone).toBe('ok');
  });
});

describe('what the eye cannot see', () => {
  it('flags a zero-width space and shows it by its abbreviation', async () => {
    const readout = await run('x​y');
    expect(readout.summary).toEqual({ tone: 'warn', text: s.summaryFlagged(3, 3, 1) });
    expect(notes(readout)).toEqual([{ tone: 'warn', text: s.invisibleFound(1) }]);
    expect(tableOf(readout).rows[1]!.slice(1, 4)).toEqual(['⟨ZWSP⟩', 'U+200B', 'ZERO WIDTH SPACE']);
  });

  it('flags a joiner between Latin letters, where it has no purpose', async () => {
    const readout = await run('a‍b');
    expect(notes(readout)).toEqual([{ tone: 'warn', text: s.invisibleFound(1) }]);
  });

  it('does not flag a joiner that shapes an Indic script', async () => {
    expect((await run('क्‍ष')).summary?.tone).toBe('ok');
  });

  it('treats bidirectional overrides as dangerous', async () => {
    const readout = await run('abc‮def');
    expect(readout.summary?.tone).toBe('danger');
    expect(notes(readout)).toEqual([{ tone: 'danger', text: s.bidiFound(1) }]);
    expect(tableOf(readout).rows[3]![7]).toBe(s.noteBidi);
  });

  it('reports a no-break space as an unusual space', async () => {
    const rows = tableOf(await run('a b')).rows;
    expect(rows[1]![1]).toBe('⟨NBSP⟩');
    expect(rows[1]![7]).toBe(s.noteSpace);
  });

  it('names controls by their alias and ignores tab and line breaks', async () => {
    const readout = await run('a\tb\r\nc\u0000');
    expect(tableOf(readout).rows.at(-1)!.slice(1, 4)).toEqual([
      '⟨NUL⟩',
      'U+0000',
      '<control> NULL',
    ]);
    expect(notes(readout)).toEqual([{ tone: 'warn', text: s.controlFound(1) }]);
  });
});

describe('spoofing', () => {
  it('flags a Latin word with a Cyrillic letter in it', async () => {
    const readout = await run('pаypal.com');
    expect(readout.summary).toEqual({ tone: 'danger', text: s.summarySpoof(1) });
    expect(notes(readout)).toEqual([
      { tone: 'danger', text: s.mixedScript('pаypal', 'Latin and Cyrillic') },
      { tone: 'warn', text: s.lookalikeFound(1) },
    ]);
    const rows = tableOf(readout).rows;
    expect(rows[1]![3]).toBe('CYRILLIC SMALL LETTER A');
    expect(rows[1]![7]).toBe(`${s.noteMixedScript}; ${s.noteLookalike('a')}`);
    expect(rows[0]![7]).toBe('');
  });

  it('names three scripts in one word', async () => {
    const readout = await run('Aоο');
    expect(notes(readout)[0]!.text).toBe(s.mixedScript('Aоο', 'Latin, Cyrillic and Greek'));
  });

  it('does not flag Japanese, Korean or Latin with digits and accents', async () => {
    for (const text of ['食べる', 'カタカナと漢字', '韓國어', 'café2024', 'naïve Ångström']) {
      const readout = await run(text);
      expect(readout.summary?.tone, text).toBe('ok');
    }
  });

  it('finds fullwidth and mathematical letters, not accented ones', () => {
    expect(asciiLookalike(0xff21, 'Lu')).toBe('A');
    expect(asciiLookalike(0x1d400, 'Lu')).toBe('A');
    expect(asciiLookalike(0x212a, 'Lu')).toBe('K');
    expect(asciiLookalike(0x0430, 'Ll')).toBe('a');
    expect(asciiLookalike(0xe9, 'Ll')).toBeUndefined();
    expect(asciiLookalike(0x41, 'Lu')).toBeUndefined();
    expect(asciiLookalike(0xb2, 'No')).toBeUndefined();
  });

  it('names more than five mixed words only by count', async () => {
    const readout = await run(Array.from({ length: 7 }, () => 'pаy').join(' '));
    const danger = notes(readout).filter((note) => note.tone === 'danger');
    expect(danger).toHaveLength(6);
    expect(danger[5]!.text).toBe(s.moreMixed(2));
  });
});

describe('code points without a character', () => {
  it('handles an unpaired surrogate', async () => {
    const readout = await run('a\ud800', 'encodings');
    expect(tableOf(readout).rows[1]).toEqual([
      '2',
      '⟨U+D800⟩',
      'U+D800',
      s.cannotEncode,
      'D800',
      '0000D800',
    ]);
    expect(stats(readout)).toEqual(['2', '2', '2', '4']);
    expect(notes(readout)).toEqual([{ tone: 'warn', text: s.surrogateFound(1) }]);
    expect(tableOf(await run('\ud800', 'escapes')).rows[0]!.slice(2)).toEqual([
      s.cannotEncode,
      '\\uD800',
      s.cannotEncode,
      '\\ud800',
    ]);
  });

  it('labels private-use, unassigned and noncharacter code points', async () => {
    const readout = await run('͸￿');
    expect(tableOf(readout).rows.map((row) => row[3])).toEqual([
      s.unnamedPrivateUse,
      s.unnamedUnassigned,
      s.unnamedNoncharacter,
    ]);
    expect(notes(readout).map((note) => note.text)).toEqual([
      s.unassignedFound(1, data.version),
      s.privateUseFound(1),
      s.noncharacterFound(1),
    ]);
    expect(data.version).toMatch(/^18\./);
  });

  it('shows the last code point and a supplementary private-use one', async () => {
    const rows = tableOf(await run('\u{10fffd}\u{10ffff}')).rows;
    expect(rows.map((row) => row[2])).toEqual(['U+10FFFD', 'U+10FFFF']);
  });
});

describe('input sizes and views', () => {
  it('handles empty and whitespace-only text', async () => {
    expect(stats(await run(''))).toEqual(['0', '0', '0', '0']);
    expect((await run('   ')).summary?.tone).toBe('ok');
  });

  it('caps table rows on long text but counts everything', async () => {
    const text = 'ab😀'.repeat(20_000);
    const readout = await run(text);
    expect(tableOf(readout).rows).toHaveLength(MAX_ROWS);
    expect(stats(readout)).toEqual(['60,000', '60,000', '80,000', '120,000']);
    expect(notes(readout)).toContainEqual({ tone: 'info', text: s.rowsCapped(MAX_ROWS, 60_000) });
  });

  it('keeps thousands of stacked marks in one grapheme', async () => {
    const readout = await run(`a${'́'.repeat(5000)}`, 'graphemes');
    expect(tableOf(readout).rows).toHaveLength(1);
  });

  it('gives each view its own columns', async () => {
    expect(tableOf(await run('a', 'escapes')).columns).toEqual([
      '#',
      s.char,
      s.html,
      s.javascript,
      s.css,
      s.python,
    ]);
    expect(tableOf(await run('a', 'graphemes')).columns).toEqual([
      '#',
      s.grapheme,
      s.codePoints,
      s.names,
    ]);
  });

  it('treats text that looks like an object key as plain text', async () => {
    expect(tableOf(await run('__proto__')).rows).toHaveLength(9);
  });
});

describe('without Intl.Segmenter', () => {
  const none = () => undefined;

  it('approximates graphemes and says so', () => {
    const analysis = analyse('é👨‍👩🇺🇸🇬🇧x', data, none);
    expect(analysis.graphemes).toEqual([[0, 1], [2, 3, 4], [5, 6], [7, 8], [9]]);
    const readout = buildReadout(analysis, data, view('characters'));
    expect(notes(readout)).toContainEqual({ tone: 'info', text: s.noSegmenter });
  });

  it('pairs regional indicators two by two', () => {
    const indicators = [0x1f1fa, 0x1f1f8, 0x1f1ec, 0x1f1e7, 0x1f1eb];
    expect(
      approximateGraphemes(
        indicators,
        indicators.map(() => 'So'),
      ),
    ).toEqual([[0, 1], [2, 3], [4]]);
  });
});

describe('characters hidden inside an emoji or after a letter', () => {
  const tags = (text: string) =>
    Array.from(text, (c) => String.fromCodePoint(0xe0000 + c.codePointAt(0)!)).join('');
  const selectors = (bytes: number[]) =>
    bytes.map((b) => String.fromCodePoint(b < 16 ? 0xfe00 + b : 0xe0100 + b - 16)).join('');

  it('flags data smuggled in variation selectors after an emoji', async () => {
    const readout = await run(`😀${selectors([72, 105, 33, 3])}`);
    expect(notes(readout)).toEqual([{ tone: 'warn', text: s.invisibleFound(4) }]);
  });

  it('flags tag characters after anything but a black flag', async () => {
    expect(notes(await run(`😀${tags('ignore this')}`))).toEqual([
      { tone: 'warn', text: s.invisibleFound(11) },
    ]);
    expect(notes(await run(`hi${tags('secret')}`))).toEqual([
      { tone: 'warn', text: s.invisibleFound(6) },
    ]);
  });

  it('flags a presentation selector after a Latin letter', async () => {
    expect(notes(await run('a\u{fe0f}b'))).toEqual([{ tone: 'warn', text: s.invisibleFound(1) }]);
  });

  it('accepts a selector after an emoji whose base is a letter, such as INFORMATION SOURCE', async () => {
    const found = notes(await run('\u{2139}\u{fe0f}')).map((note) => note.text);
    expect(found).not.toContain(s.invisibleFound(1));
    expect(notes(await run('\u{2139}\u{fe0f}\u{fe0f}'))).toContainEqual({
      tone: 'warn',
      text: s.invisibleFound(1),
    });
  });

  it('still accepts real sequences: subdivision flags, keycaps, ideographic variants', async () => {
    const england = `\u{1f3f4}${tags('gbeng')}\u{e007f}`;
    for (const text of [
      england,
      '1\u{fe0f}\u{20e3}',
      '\u{845b}\u{e0100}',
      '👨‍❤️‍👨',
      '\u{a9}\u{fe0f}',
      '#\u{fe0f}\u{20e3}',
    ]) {
      expect((await run(text)).summary?.tone, text).toBe('ok');
    }
  });
});
