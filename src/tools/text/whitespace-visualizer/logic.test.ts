import { describe, expect, it } from 'vitest';
import type { ReadoutSection } from '@/lib/readout';
import {
  analyse,
  cleanText,
  codePointLabel,
  decodeTextFile,
  inspect,
  PREVIEW_LIMIT,
} from './logic';
import type { Options } from './options';

const base: Options = { markSpaces: false, normalizeSpaces: true, trimTrailing: false };

function marked(text: string, options: Options = base): string {
  return analyse(text, options)
    .segments.map((segment) => (segment.tone === 'hit' ? `[${segment.text}]` : segment.text))
    .join('');
}

function section<K extends ReadoutSection['kind']>(
  sections: ReadoutSection[],
  kind: K,
  title?: string,
): Extract<ReadoutSection, { kind: K }> | undefined {
  return sections.find(
    (item): item is Extract<ReadoutSection, { kind: K }> =>
      item.kind === kind && (title === undefined || ('title' in item && item.title === title)),
  );
}

describe('finding hidden characters', () => {
  it('finds and names the usual suspects', () => {
    const text = 'a\u00a0b\u200bc\u200dd\ufeffe\u00adf\u2009g';
    const result = analyse(text, base);
    expect(result.unusual).toBe(6);
    expect(result.rows.map((row) => codePointLabel(row.cp))).toEqual([
      'U+00A0',
      'U+200B',
      'U+200D',
      'U+FEFF',
      'U+00AD',
      'U+2009',
    ]);
    expect(marked(text)).toBe('a[‹NBSP›]b[‹ZWSP›]c[‹ZWJ›]d[‹BOM›]e[‹SHY›]f[‹THSP›]g');
  });

  it('reports none in ordinary text, accents and other scripts', () => {
    const readout = inspect('Café — naïve 東京 Ελληνικά, done.\nSecond line.', base);
    expect(readout.summary).toEqual({ tone: 'ok', text: 'No hidden or unusual characters found.' });
    expect(section(readout.sections, 'table')).toBeUndefined();
  });

  it('counts each character and remembers where it first appears', () => {
    const readout = inspect('ab\n\u200bx\u200b\u200b', base);
    expect(readout.summary).toEqual({
      tone: 'warn',
      text: '3 hidden or unusual characters found.',
    });
    const table = section(readout.sections, 'table');
    expect(table?.rows).toEqual([['Zero-width space', 'U+200B', '‹ZWSP›', '3', 'Line 2, col 1']]);
  });

  it('marks tabs and counts them without calling them unusual', () => {
    const result = analyse('a\tb\t\tc', base);
    expect(result.tabs).toBe(3);
    expect(result.unusual).toBe(0);
    expect(marked('a\tb')).toBe('a[→]\tb');
  });

  it('labels control characters by code point', () => {
    expect(marked('a\u0007b\u007f')).toBe('a[‹U+0007›]b[‹U+007F›]');
    expect(cleanText('a\u0007b\u007f', base)).toBe('ab');
  });

  it('warns about direction controls', () => {
    const readout = inspect('if (admin \u202e) {}', base);
    expect(
      readout.sections.some((item) => item.kind === 'note' && /direction/.test(item.text)),
    ).toBe(true);
    expect(cleanText('x\u202ey\u2066z\u200f', base)).toBe('xyz');
  });

  it('flags the replacement character and keeps it', () => {
    const readout = inspect('caf�', base);
    expect(
      readout.sections.some((item) => item.kind === 'note' && /wrong encoding/.test(item.text)),
    ).toBe(true);
    expect(cleanText('caf�', base)).toBe('caf�');
  });
});

describe('emoji', () => {
  it('leaves joiners and selectors inside emoji alone', () => {
    const family = '👨\u200d👩\u200d👧';
    const heart = '❤\ufe0f';
    const thumbs = '👍🏽\u200d';
    const result = analyse(`${family} ${heart} 1\ufe0f⃣`, base);
    expect(result.unusual).toBe(0);
    expect(result.emojiParts).toBe(4);
    expect(cleanText(`${family} ${heart}`, base)).toBe(`${family} ${heart}`);
    // A joiner with nothing after it joins nothing, so it is reported.
    expect(analyse(thumbs, base).unusual).toBe(1);
  });

  it('keeps subdivision flags but reveals tag text hidden elsewhere', () => {
    const scotland = '🏴\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}';
    expect(analyse(scotland, base).unusual).toBe(0);
    expect(cleanText(scotland, base)).toBe(scotland);

    const hidden = [...'run me'].map((char) => String.fromCodePoint(0xe0000 + char.charCodeAt(0)));
    const text = `Hello${hidden.join('')} world`;
    const result = analyse(text, base);
    expect(result.hiddenText).toBe('run me');
    expect(result.unusual).toBe(6);
    expect(result.rows).toHaveLength(1);
    expect(cleanText(text, base)).toBe('Hello world');
    const table = section(inspect(text, base).sections, 'table');
    expect(table?.rows[0]?.slice(0, 4)).toEqual(['Tag character', 'U+E0000–U+E007F', '‹TAG›', '6']);
  });

  it('reports a stray variation selector', () => {
    expect(marked('a\ufe0fb')).toBe('a[‹VS16›]b');
    expect(marked('a\u{e0100}b')).toBe('a[‹VS17›]b');
  });
});

describe('spaces and line ends', () => {
  it('marks spaces only at line ends unless asked', () => {
    expect(marked('a b  \nc ')).toBe('a b[·][·][↵]\nc[·]');
    expect(marked('a b', { ...base, markSpaces: true })).toBe('a[·]b');
    expect(analyse('a b  \nc \n\nd', base).trailingLines).toBe(2);
    expect(analyse('a\t\nb', base).trailingLines).toBe(1);
    expect(analyse('   ', base).trailingLines).toBe(1);
    expect(analyse('a\n\n', base).trailingLines).toBe(0);
  });

  it('counts line ending styles and warns when they are mixed', () => {
    const result = analyse('a\r\nb\nc\rd\r\n', base);
    expect(result.endings).toEqual({ lf: 1, crlf: 2, cr: 1 });
    expect(result.lines).toBe(5);
    expect(marked('a\r\nb\rc')).toBe('a[␍↵]\nb[␍]\nc');
    expect(analyse('a \r\nb', base).trailingLines).toBe(1);
    expect(analyse('a\r\n\r\nb', base).trailingLines).toBe(0);
    const readout = inspect('a\r\nb\n', base);
    expect(readout.sections.some((item) => item.kind === 'note' && /mixes/.test(item.text))).toBe(
      true,
    );
  });

  it('turns unusual spaces into plain ones when cleaning, if asked', () => {
    const text = '10\u00a0km\u202fh\u3000x';
    expect(cleanText(text, base)).toBe('10 km h x');
    expect(cleanText(text, { ...base, normalizeSpaces: false })).toBe(text);
  });

  it('trims line ends when cleaning, if asked', () => {
    const text = 'a  \nb\t\n c \u00a0';
    expect(cleanText(text, base)).toBe(text.replace('\u00a0', ' '));
    expect(cleanText(text, { ...base, trimTrailing: true })).toBe('a\nb\n c');
  });

  it('turns Unicode line separators into line feeds', () => {
    expect(cleanText('a\u2028b\u2029c\u0085d', base)).toBe('a\nb\nc\nd');
    expect(analyse('a\u2028b', base).lines).toBe(2);
  });
});

describe('the readout', () => {
  it('offers the cleaned text only when cleaning changes something', () => {
    const dirty = inspect('a\u200bb', base);
    expect(section(dirty.sections, 'code', 'Cleaned text')?.text).toBe('ab');
    const clean = inspect('plain text', base);
    expect(section(clean.sections, 'code', 'Cleaned text')).toBeUndefined();
  });

  it('caps the marked view on very large input but counts everything', () => {
    const big = 'word\u200b '.repeat(200_000);
    const result = analyse(big, base);
    expect(result.unusual).toBe(200_000);
    expect(result.total).toBe(big.length);
    expect(result.previewed).toBe(PREVIEW_LIMIT);
    const shown = result.segments.reduce((sum, segment) => sum + [...segment.text].length, 0);
    expect(shown).toBeLessThan(PREVIEW_LIMIT * 2);
    expect(result.cleaned).toBe('word '.repeat(200_000));
    const notes = inspect(big, base).sections.filter((item) => item.kind === 'note');
    expect(notes.some((note) => note.text.includes('first 10,000 of 1,200,000'))).toBe(true);
  });

  it('handles a long run of spaces quickly', () => {
    const text = `${' '.repeat(500_000)}x`;
    const started = performance.now();
    expect(analyse(text, base).trailingLines).toBe(0);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('handles empty and astral-only input', () => {
    expect(analyse('', base).unusual).toBe(0);
    expect(analyse('𝒜\u{1d49d}', base).unusual).toBe(0);
  });
});

describe('decoding files', () => {
  it('keeps a UTF-8 byte order mark so it can be reported', () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x68, 0x69]);
    expect(decodeTextFile(bytes)).toBe('\ufeffhi');
    expect(analyse(decodeTextFile(bytes), base).unusual).toBe(1);
  });

  it('reads UTF-16 with a byte order mark', () => {
    expect(decodeTextFile(new Uint8Array([0xff, 0xfe, 0x68, 0x00]))).toBe('\ufeffh');
    expect(decodeTextFile(new Uint8Array([0xfe, 0xff, 0x00, 0x68]))).toBe('\ufeffh');
  });

  it('shows bytes that are not UTF-8 as replacement characters', () => {
    expect(decodeTextFile(new Uint8Array([0x63, 0xe9]))).toBe('c�');
  });
});

describe('review cases', () => {
  it('keeps CRLF and CR line endings in the cleaned text', () => {
    expect(cleanText('a\r\nb\rc\nd', base)).toBe('a\r\nb\rc\nd');
    expect(cleanText('a​\r\nb', base)).toBe('a\r\nb');
    expect(cleanText('a  \r\nb ', { ...base, trimTrailing: true })).toBe('a\r\nb');
    const readout = inspect('one\r\ntwo\r\n', base);
    expect(section(readout.sections, 'code', 'Cleaned text')).toBeUndefined();
  });

  it('leaves keycap and heart emoji selectors alone', () => {
    expect(analyse('1️⃣ ❤️', base).unusual).toBe(0);
  });

  it('counts and strips a megabyte of zero-width spaces quickly', () => {
    const text = '​'.repeat(1_000_000);
    const started = performance.now();
    const result = analyse(text, base);
    expect(result.unusual).toBe(1_000_000);
    expect(result.cleaned).toBe('');
    expect(performance.now() - started).toBeLessThan(3000);
  });

  it('survives a lone surrogate and empty input', () => {
    expect(cleanText('a\ud800b', base)).toBe('a\ud800b');
    expect(inspect('', base).summary?.tone).toBe('ok');
  });
});
