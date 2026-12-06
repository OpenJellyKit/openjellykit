import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { FONT_IDS, FONTS } from './fonts';
import {
  alignBlocks,
  columnsOf,
  describeChar,
  drawBanner,
  glyphHasInk,
  loadFont,
  makeBanner,
  MAX_CHARS,
  MAX_LINES,
  splitInput,
  wrapInComment,
  type BannerFont,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const base: Options = defaultValues(fields);
const options = (patch: Partial<Options>): Options => ({ ...base, ...patch });

/** A toy font, three rows high, that draws each letter as a box of itself. */
const boxFont: BannerFont = {
  height: 3,
  hasGlyph: (codePoint) => codePoint >= 0x41 && codePoint <= 0x5a,
  draw: (line) => {
    const letters = [...line];
    const row = (map: (c: string) => string) => letters.map(map).join('');
    return [row((c) => (c === ' ' ? '  ' : `${c}${c}`)), row(() => '  '), row(() => '  ')].join(
      '\n',
    );
  },
};

describe('the font list', () => {
  const require = createRequire(import.meta.url);
  const dir = require.resolve('figlet/importable-fonts/Letter.js').replace(/Letter\.js$/, '');
  const headerOf = (file: string) => readFileSync(`${dir}${file}.js`, 'utf8').slice(0, 1500);
  const fileNames: Record<string, string> = {
    'ansi-compact': 'ANSI Compact',
    classy: 'Classy',
    'coder-mini': 'Coder Mini',
    emboss: 'Emboss',
    'emboss-2': 'Emboss 2',
    future: 'Future',
    'future-smooth': 'Future Smooth',
    'future-thin': 'Future Thin',
    pagga: 'Pagga',
    'small-block': 'Small Block',
    'small-braille': 'Small Braille',
    letter: 'Letter',
  };

  it('offers exactly the fields’ fonts, each with a credit', () => {
    expect(FONT_IDS.sort()).toEqual(Object.keys(fileNames).sort());
    for (const id of FONT_IDS) expect(FONTS[id].credit.length).toBeGreaterThan(20);
  });

  it('offers only fonts whose header lets them be passed on', () => {
    for (const id of FONT_IDS) {
      const header = headerOf(fileNames[id] ?? '');
      expect(
        /free to use and distribute \/ MIT License|You can redistribute it and\/or modify it/.test(
          header,
        ),
        id,
      ).toBe(true);
    }
  });

  it('credits the author named in each header', () => {
    for (const id of FONT_IDS) {
      const header = headerOf(fileNames[id] ?? '');
      const author = /Loic Cressot|Francesco Poli|Sam Hocevar/.exec(header)?.[0];
      expect(author, id).toBeDefined();
      expect(FONTS[id].credit).toContain(author);
      if (header.includes('John Goodliff')) expect(FONTS[id].credit).toContain('John Goodliff');
    }
  });

  it('loads every font and draws the uppercase alphabet with it', async () => {
    for (const id of FONT_IDS) {
      const banner = await makeBanner('ABC', options({ font: id }));
      expect(banner.art, id).not.toBe('');
      expect(banner.missing, id).toEqual([]);
      if (FONTS[id].drawsWith === 'ascii') expect(banner.art).toMatch(/^[\x20-\x7e\n]+$/);
      else expect(banner.art).toMatch(/[^\x20-\x7e\n]/);
    }
  });
});

describe('plain ASCII', () => {
  it('is what the tool draws by default', () => {
    expect(base.font).toBe('letter');
    expect(FONTS[base.font].drawsWith).toBe('ascii');
    expect(FONT_IDS.filter((id) => FONTS[id].drawsWith === 'ascii')).toEqual(['letter']);
  });

  it('is what Letter draws every printable ASCII character with', async () => {
    let printable = '';
    for (let code = 0x21; code <= 0x7e; code += 1) printable += String.fromCharCode(code);
    const banner = await makeBanner(printable, options({ font: 'letter', wrap: false }));
    expect(banner.missing).toEqual([]);
    expect(banner.art).toMatch(/^[\x20-\x7e\n]+$/);
    // Its few other characters are drawn with non-ASCII characters, as the copy says.
    const accented = await makeBanner('Ä', options({ font: 'letter' }));
    expect(accented.missing).toEqual([]);
    expect(accented.art).toContain('Ä');
    expect((await makeBanner('äß─', options({ font: 'letter' }))).art).toMatch(/[^\x00-\x7f]/);
  });
});

describe('makeBanner with real fonts', () => {
  it('draws exactly what the library draws, in every spacing', async () => {
    const figlet = (await import('figlet')).default;
    const layouts = {
      default: 'default',
      full: 'full',
      fitted: 'fitted',
      smush: 'controlled smushing',
      universal: 'universal smushing',
    } as const;
    for (const font of ['future', 'pagga', 'small-braille', 'ansi-compact'] as const) {
      await loadFont(font);
      for (const [layout, horizontalLayout] of Object.entries(layouts)) {
        const rows = figlet
          .textSync('Hi!', { font, horizontalLayout })
          .split('\n')
          .map((row) => row.trimEnd());
        while (rows[0] === '') rows.shift();
        while (rows.at(-1) === '') rows.pop();
        const banner = await makeBanner(
          'Hi!',
          options({ font, layout: layout as Options['layout'], wrap: false }),
        );
        expect(banner.art, `${font} ${layout}`).toBe(rows.join('\n'));
      }
    }
  });

  it('draws Hi! in Future as its font file draws H, i and !', async () => {
    const banner = await makeBanner('Hi!', options({ font: 'future', layout: 'full' }));
    expect(banner.art).toBe(['╻ ╻╻╻', '┣━┫┃╹', '╹ ╹╹╹'].join('\n'));
  });

  it('reads as the text it spells, without the characters it left out', async () => {
    const banner = await makeBanner('Hé  world\n\nfoo', options({ font: 'letter' }));
    expect(banner.reading).toBe('H world foo');
    expect(s.resultLabel(banner.reading)).toBe('Banner reading: H world foo');
    expect((await makeBanner('', base)).reading).toBe('');
  });

  it('lists invisible and combining characters it cannot draw by code point', async () => {
    const banner = await makeBanner('A‍b‎‮c̃ 👍', options({ font: 'letter' }));
    expect(banner.missing.map(describeChar)).toEqual([
      'U+200D',
      'U+200E',
      'U+202E',
      'U+0303',
      '👍',
    ]);
  });

  it('draws HI in Letter, letter by letter, at full width', async () => {
    const banner = await makeBanner('HI', options({ font: 'letter', layout: 'full' }));
    expect(banner.art).toBe(
      ['H   H III', 'H   H  I', 'HHHHH  I', 'H   H  I', 'H   H III'].join('\n'),
    );
    expect(banner.lines).toBe(5);
    expect(banner.columns).toBe(9);
  });

  it('brings the letters closer as the spacing tightens', async () => {
    const widths: number[] = [];
    for (const layout of ['full', 'fitted', 'universal'] as const) {
      widths.push((await makeBanner('HELLO', options({ font: 'letter', layout }))).columns);
    }
    expect(widths[0]).toBeGreaterThan(widths[1] ?? 0);
    expect(widths[1]).toBeGreaterThanOrEqual(widths[2] ?? 0);
  });

  it('never leaves a space at the end of a line', async () => {
    for (const id of FONT_IDS) {
      const banner = await makeBanner('Ab c\n  d ', options({ font: id }));
      for (const line of banner.art.split('\n')) expect(line, id).toBe(line.trimEnd());
    }
  });

  it('wraps at the chosen width, and not when wrapping is off', async () => {
    const text = 'WRAP THIS LONG LINE OF WORDS';
    const wrapped = await makeBanner(text, options({ font: 'letter', wrap: true, width: 40 }));
    expect(wrapped.columns).toBeLessThanOrEqual(40);
    expect(wrapped.lines).toBeGreaterThan(5);
    const long = await makeBanner(text, options({ font: 'letter', wrap: false }));
    expect(long.lines).toBe(5);
    expect(long.columns).toBeGreaterThan(40);
  });

  it('says which characters the font has no letters for, once each', async () => {
    const banner = await makeBanner('Aé日é\u0007', options({ font: 'letter' }));
    expect(banner.missing).toEqual(['é', '日', '\u0007']);
    expect(banner.art).not.toBe('');
    expect(s.leftOut(3, banner.missing.map(describeChar).join(' '))).toBe(
      'Left out 3 characters this font has no letters for: é 日 U+0007.',
    );
  });

  it('reports a letter outside the font, even in a font with accents', async () => {
    expect((await makeBanner('Aé', options({ font: 'future' }))).missing).toEqual(['é']);
    expect((await makeBanner('Aé', options({ font: 'classy' }))).missing).toEqual([]);
  });

  it('treats a letter drawn as nothing as missing', () => {
    expect(glyphHasInk(['$$', ' $ ', ''], '$')).toBe(false);
    expect(glyphHasInk(['$$', ' #'], '$')).toBe(true);
    expect(glyphHasInk(undefined, '$')).toBe(false);
  });

  it('composes an accent typed as two code points', async () => {
    // ANSI Compact draws Ä (one of the characters every font file carries).
    const banner = await makeBanner('Ä', options({ font: 'ansi-compact' }));
    expect(banner.missing).toEqual([]);
    const composed = await makeBanner('Ä', options({ font: 'ansi-compact' }));
    expect(banner.art).toBe(composed.art);
  });

  it('refuses text with nothing the font can draw', async () => {
    await expect(makeBanner('日本語', options({ font: 'letter' }))).rejects.toThrow(
      s.nothingDrawable,
    );
  });

  it('returns nothing for empty or blank text', async () => {
    expect((await makeBanner('', base)).art).toBe('');
    expect((await makeBanner(' \n\t ', base)).art).toBe('');
  });

  it('wraps the result in comment marks', async () => {
    const banner = await makeBanner('HI', options({ font: 'letter', comment: 'hash' }));
    expect(banner.art.split('\n').every((line) => line.startsWith('#'))).toBe(true);
  });

  it('says in words when a font cannot be loaded, as offline, and tries again later', async () => {
    vi.resetModules();
    const fonts = await import('./fonts');
    const logic = await import('./logic');
    const load = fonts.FONTS.pagga.load;
    fonts.FONTS.pagga.load = () =>
      Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
    await expect(logic.makeBanner('A', options({ font: 'pagga' }))).rejects.toThrow(s.fontFailed);
    fonts.FONTS.pagga.load = load;
    expect((await logic.makeBanner('A', options({ font: 'pagga' }))).art).not.toBe('');
  });

  it('keeps the same font loaded between calls', async () => {
    expect(await loadFont('letter')).toBe(await loadFont('letter'));
  });
});

describe('splitInput', () => {
  it('turns tabs and other spaces into plain spaces and line ends into \\n', () => {
    expect(splitInput('a\tb c\r\nd\re')).toEqual(['a b c', 'd', 'e']);
  });

  it('drops blank lines at the ends but keeps them inside', () => {
    expect(splitInput('\n\nA\n\nB\n \n')).toEqual(['A', '', 'B']);
  });

  it('enforces the character and line limits', () => {
    expect(splitInput('x'.repeat(MAX_CHARS))).toHaveLength(1);
    expect(() => splitInput('x'.repeat(MAX_CHARS + 1))).toThrow(s.tooLong(MAX_CHARS));
    // Counted as people see characters: an emoji is one.
    expect(splitInput('👍'.repeat(MAX_CHARS))).toHaveLength(1);
    expect(splitInput(Array(MAX_LINES).fill('a').join('\n'))).toHaveLength(MAX_LINES);
    expect(() =>
      splitInput(
        Array(MAX_LINES + 1)
          .fill('a')
          .join('\n'),
      ),
    ).toThrow(s.tooManyLines(MAX_LINES));
  });
});

describe('drawBanner', () => {
  it('draws each input line as its own block', () => {
    const banner = drawBanner(['AB', 'C'], boxFont, options({ wrap: false }));
    expect(banner.art).toBe(['AABB', '', '', 'CC'].join('\n'));
  });

  it('aligns shorter blocks to the right or the center', () => {
    expect(drawBanner(['AB', 'C'], boxFont, options({ align: 'right' })).art).toBe(
      ['AABB', '', '', '  CC'].join('\n'),
    );
    expect(drawBanner(['ABC', 'D'], boxFont, options({ align: 'center' })).art).toBe(
      ['AABBCC', '', '', '  DD'].join('\n'),
    );
  });

  it('ignores the unknown characters it reports', () => {
    const banner = drawBanner(['A-B'], boxFont, base);
    expect(banner.missing).toEqual(['-']);
    expect(banner.art).toBe('AABB');
  });
});

describe('alignBlocks', () => {
  it('trims ends and drops blank rows above and below', () => {
    expect(
      alignBlocks(
        [
          ['  ', 'ab  ', ''],
          ['x ', '   '],
        ],
        'left',
      ),
    ).toEqual(['ab', '', 'x']);
  });

  it('handles no blocks at all', () => {
    expect(alignBlocks([], 'center')).toEqual([]);
  });
});

describe('wrapInComment', () => {
  const rows = ['/_\\', '', '*/ --> --!>'];

  it('prefixes every line for line comments', () => {
    expect(wrapInComment(rows, 'slash')).toBe('// /_\\\n//\n// */ --> --!>');
    expect(wrapInComment(rows, 'hash')).toBe('# /_\\\n#\n# */ --> --!>');
  });

  it('cannot be closed early by the drawing inside a block comment', () => {
    const block = wrapInComment(rows, 'block');
    expect(block.startsWith('/*\n')).toBe(true);
    expect(block.endsWith('\n*/')).toBe(true);
    expect(block.slice(2, -2)).not.toContain('*/');
  });

  it('cannot be closed early by the drawing inside an HTML comment', () => {
    const html = wrapInComment(rows, 'html');
    expect(html.startsWith('<!--\n')).toBe(true);
    expect(html.endsWith('\n-->')).toBe(true);
    const inside = html.slice(4, -3);
    expect(inside).not.toMatch(/--!?>/);
  });

  it('leaves the rows alone without a comment', () => {
    expect(wrapInComment(rows, 'none')).toBe(rows.join('\n'));
  });
});

describe('describeChar and columnsOf', () => {
  it('shows visible characters and names invisible ones', () => {
    expect(describeChar('é')).toBe('é');
    expect(describeChar('😀')).toBe('😀');
    expect(describeChar('‏')).toBe('U+200F');
    expect(describeChar('́')).toBe('U+0301');
  });

  it('counts columns by code point', () => {
    expect(columnsOf('▄▄█')).toBe(3);
    expect(columnsOf('⣇⣸')).toBe(2);
    expect(columnsOf('')).toBe(0);
  });
});
