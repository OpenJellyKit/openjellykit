import { describe, expect, it } from 'vitest';
import {
  STYLE_IDS,
  applyStyle,
  flipText,
  styleCoverage,
  toPlainText,
  unflipText,
  type StyleId,
} from './index';
import { FLIP, MAPPED_STYLES } from './tables';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';
const DEFAULT_PLAIN = { stripMarks: true, unflip: false, normalizeAll: false };

const MATH_STYLES = [
  'bold',
  'italic',
  'boldItalic',
  'sans',
  'sansBold',
  'sansItalic',
  'sansBoldItalic',
  'script',
  'boldScript',
  'fraktur',
  'boldFraktur',
  'doubleStruck',
  'monospace',
] as const;

describe('applyStyle: known code points', () => {
  it('writes mathematical bold letters and digits', () => {
    expect(applyStyle('Ab9', 'bold')).toBe('\u{1D400}\u{1D41B}\u{1D7D7}');
  });

  it('fills the holes of the mathematical block from Letterlike Symbols', () => {
    expect(applyStyle('h', 'italic')).toBe('ℎ');
    expect(applyStyle('BHe', 'script')).toBe('ℬℋℯ');
    expect(applyStyle('CZ', 'fraktur')).toBe('ℭℨ');
    expect(applyStyle('NR', 'doubleStruck')).toBe('ℕℝ');
  });

  it('writes circled, negative and squared forms', () => {
    expect(applyStyle('Aa0 9', 'circled')).toBe('Ⓐⓐ⓪ ⑨');
    expect(applyStyle('ab0', 'negativeCircled')).toBe('\u{1F150}\u{1F151}⓿');
    expect(applyStyle('a', 'squared')).toBe('\u{1F130}');
    expect(applyStyle('z', 'negativeSquared')).toBe('\u{1F189}');
    expect(applyStyle('aA1', 'parenthesized')).toBe('⒜\u{1F110}⑴');
  });

  it('writes fullwidth text with an ideographic space', () => {
    expect(applyStyle('Hi !', 'fullwidth')).toBe('Ｈｉ　！');
  });

  it('writes small capitals, keeping capitals and the letters Unicode lacks', () => {
    expect(applyStyle('Hello', 'smallCaps')).toBe('Hᴇʟʟᴏ');
    expect(applyStyle('qx', 'smallCaps')).toBe('qx');
  });

  it('writes superscripts', () => {
    expect(applyStyle('x2+1', 'superscript')).toBe('ˣ²⁺¹');
  });

  it('adds combining marks after every character but line breaks', () => {
    expect(applyStyle('ab', 'strikethrough')).toBe('a̶b̶');
    expect(applyStyle('a b\nc', 'underline')).toBe('a̲ ̲b̲\nc̲');
    expect(applyStyle('a\r\nb', 'slash')).toBe('a̸\r\nb̸');
    expect(applyStyle('x', 'doubleUnderline')).toBe('x̳');
    expect(applyStyle('x', 'overline')).toBe('x̅');
  });

  it('marks a whole emoji or accented cluster once', () => {
    expect(applyStyle('👍🏽', 'strikethrough')).toBe('👍🏽̶');
    expect(applyStyle('é', 'strikethrough')).toBe('é̶');
  });
});

describe('applyStyle: properties', () => {
  it.each(MATH_STYLES)('%s letters all decompose back to the letter (NFKC)', (style) => {
    for (const letter of LETTERS) {
      const styled = applyStyle(letter, style);
      expect(styled).not.toBe(letter);
      expect(styled.normalize('NFKC')).toBe(letter);
    }
  });

  it.each(['bold', 'sans', 'sansBold', 'doubleStruck', 'monospace'] as const)(
    '%s digits decompose back to the digit',
    (style) => {
      for (const digit of DIGITS) expect(applyStyle(digit, style).normalize('NFKC')).toBe(digit);
    },
  );

  it('never maps two characters of one style to the same output', () => {
    for (const map of Object.values(MAPPED_STYLES)) {
      // Blocks with capitals only give a small letter its capital's form on purpose.
      const own = [...map].filter(
        ([key, value]) => !(/^[a-z]$/.test(key) && map.get(key.toUpperCase()) === value),
      );
      expect(new Set(own.map(([, value]) => value)).size).toBe(own.length);
    }
  });

  it('keeps accents on styled letters and leaves other scripts alone', () => {
    expect(applyStyle('é', 'bold')).toBe('\u{1D41E}́');
    expect(applyStyle('Ωж中😀', 'bold')).toBe('Ωж中😀');
  });

  it('returns empty text unchanged in every style', () => {
    for (const style of STYLE_IDS) expect(applyStyle('', style)).toBe('');
  });

  it('handles large input', () => {
    const text = 'Hello world 123 '.repeat(20_000);
    for (const style of STYLE_IDS) expect(applyStyle(text, style).length).toBeGreaterThan(0);
    expect(toPlainText(applyStyle(text, 'bold'), DEFAULT_PLAIN).text).toBe(text);
  });

  it('reports which styles cover digits', () => {
    expect(styleCoverage('bold')).toEqual({ letters: true, digits: true });
    expect(styleCoverage('script')).toEqual({ letters: true, digits: false });
    expect(styleCoverage('squared')).toEqual({ letters: true, digits: false });
    expect(styleCoverage('smallCaps')).toEqual({ letters: false, digits: false });
    expect(styleCoverage('strikethrough')).toEqual({ letters: true, digits: true });
  });

  it('lists 27 styles', () => {
    expect(STYLE_IDS).toHaveLength(27);
    expect(new Set(STYLE_IDS).size).toBe(27);
  });
});

describe('flipText and unflipText', () => {
  it('rotates and reverses', () => {
    expect(flipText('hello')).toBe('ollǝɥ');
    expect(flipText('Why?')).toBe('¿ʎɥM');
    expect(flipText('ab\ncd')).toBe('pɔ\nqɐ');
  });

  it('keeps emoji and accents whole and line endings in order', () => {
    expect(flipText('a👍🏽')).toBe('👍🏽ɐ');
    expect(flipText('é')).toBe('ǝ́');
    expect(flipText('a\r\nb')).toBe('q\r\nɐ');
  });

  it('is a one-to-one table', () => {
    const outputs = new Set(FLIP.values());
    expect(outputs.size).toBe(FLIP.size);
  });

  it('round-trips printable ASCII', () => {
    let ascii = '';
    for (let code = 0x20; code < 0x7f; code++) ascii += String.fromCharCode(code);
    expect(unflipText(flipText(ascii))).toBe(ascii);
    expect(unflipText(flipText('Ünïcödé 中文 😀')).normalize('NFC')).toBe('Ünïcödé 中文 😀');
  });
});

describe('toPlainText', () => {
  it('converts every mapped style back, letters and digits', () => {
    const plain = `${LETTERS} ${DIGITS}`;
    const caseless: StyleId[] = ['negativeCircled', 'squared', 'negativeSquared'];
    for (const style of Object.keys(MAPPED_STYLES) as StyleId[]) {
      const back = toPlainText(applyStyle(plain, style), DEFAULT_PLAIN).text;
      if (style === 'smallCaps' || caseless.includes(style)) {
        expect(back.toLowerCase()).toBe(plain.toLowerCase());
      } else {
        expect(back).toBe(plain);
      }
    }
  });

  it('counts what it converted', () => {
    expect(toPlainText('\u{1D407}\u{1D422} there', DEFAULT_PLAIN)).toEqual({
      text: 'Hi there',
      converted: 2,
    });
    expect(toPlainText('plain', DEFAULT_PLAIN)).toEqual({ text: 'plain', converted: 0 });
    expect(toPlainText('', DEFAULT_PLAIN)).toEqual({ text: '', converted: 0 });
  });

  it('removes strike and underline marks, but only when asked', () => {
    const struck = applyStyle('sale', 'strikethrough');
    expect(toPlainText(struck, DEFAULT_PLAIN).text).toBe('sale');
    expect(toPlainText(struck, { ...DEFAULT_PLAIN, stripMarks: false }).text).toBe(struck);
    expect(toPlainText('é', DEFAULT_PLAIN).text).toBe('é');
  });

  it('turns upside-down text back only when asked', () => {
    const flipped = flipText('Hello, world!');
    expect(toPlainText(flipped, DEFAULT_PLAIN).text).toBe(flipped);
    expect(toPlainText(flipped, { ...DEFAULT_PLAIN, unflip: true }).text).toBe('Hello, world!');
  });

  it('leaves symbols, fractions and other scripts unless full normalisation is on', () => {
    const text = 'x² ½ ™ ﬁ café Ωж 中 😀';
    expect(toPlainText(text, DEFAULT_PLAIN).text).toBe('x2 ½ ™ ﬁ café Ωж 中 😀');
    expect(toPlainText(text, { ...DEFAULT_PLAIN, normalizeAll: true }).text).toBe(
      'x2 1⁄2 TM fi café Ωж 中 😀',
    );
  });

  it('converts parenthesised forms and dingbat digits', () => {
    expect(toPlainText('⒜⑴❿⓿', DEFAULT_PLAIN).text).toBe('a1100');
  });

  it('converts mathematical Greek to Greek letters', () => {
    expect(toPlainText('\u{1D6A8}', DEFAULT_PLAIN).text).toBe('Α');
  });

  it('keeps a decomposed accent on a styled letter', () => {
    expect(toPlainText(applyStyle('café', 'script'), DEFAULT_PLAIN).text.normalize('NFC')).toBe(
      'café',
    );
  });
});

describe('hostile and large input', () => {
  it('survives lone surrogates and control characters', () => {
    for (const style of STYLE_IDS) {
      expect(() => applyStyle('a\uD800b\u0000c', style)).not.toThrow();
    }
    expect(toPlainText('\uD800\u{1D400}', DEFAULT_PLAIN).text).toBe('\uD800A');
  });

  it('round-trips styled text back through toPlainText', () => {
    const text = 'Hello World 2025 '.repeat(600);
    for (const style of ['bold', 'script', 'circled', 'fullwidth', 'monospace'] as const) {
      expect(toPlainText(applyStyle(text, style), DEFAULT_PLAIN).text).toBe(text);
    }
    expect(toPlainText(applyStyle('Full price!', 'strikethrough'), DEFAULT_PLAIN).text).toBe(
      'Full price!',
    );
  });

  it('converts 1 MB quickly', () => {
    const text = applyStyle('abc XYZ 123 ', 'bold').repeat(20_000);
    const started = performance.now();
    toPlainText(text, { stripMarks: true, unflip: true, normalizeAll: true });
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
