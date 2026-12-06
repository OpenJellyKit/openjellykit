import { describe, expect, it } from 'vitest';
import { convertEscapes, escapeText, type Options, unescapeText } from './logic';

const base: Options = { mode: 'encode', style: 'js', scope: 'nonAscii', uppercase: false };
const esc = (text: string, options: Partial<Options> = {}) =>
  escapeText(text, { ...base, ...options });

const STYLES = ['js', 'es6', 'htmlDec', 'htmlHex', 'css'] as const;

describe('escaping', () => {
  it('writes each style for a BMP and an astral character', () => {
    expect(esc('é😀', { style: 'js' })).toBe('\\u00e9\\ud83d\\ude00');
    expect(esc('é😀', { style: 'es6' })).toBe('\\u{e9}\\u{1f600}');
    expect(esc('é😀', { style: 'htmlDec' })).toBe('&#233;&#128512;');
    expect(esc('é😀', { style: 'htmlHex', uppercase: true })).toBe('&#xE9;&#x1F600;');
    expect(esc('é😀', { style: 'css' })).toBe('\\e9\\1f600');
  });

  it('writes JavaScript escapes that a JSON parser reads back', () => {
    const text = 'naïve 日本 😀';
    expect(JSON.parse(`"${esc(text)}"`)).toBe(text);
  });

  it('leaves ASCII, tabs and new lines alone unless asked to escape everything', () => {
    expect(esc('a b\tc\n')).toBe('a b\tc\n');
    expect(esc('ab', { scope: 'all' })).toBe('\\u0061\\u0062');
    expect(esc('\u0000\u007f', { style: 'htmlDec' })).toBe('&#0;&#127;');
  });

  it('always escapes the escape character itself', () => {
    expect(esc('a\\b')).toBe('a\\u005cb');
    expect(esc('Tom & Jerry', { style: 'htmlDec' })).toBe('Tom &#38; Jerry');
    expect(esc('a\\b', { style: 'css' })).toBe('a\\5c b');
  });

  it('ends a CSS escape with a space only when the next character would run into it', () => {
    expect(esc('éa', { style: 'css' })).toBe('\\e9 a');
    expect(esc('é ', { style: 'css' })).toBe('\\e9  ');
    expect(esc('éz', { style: 'css' })).toBe('\\e9z');
    expect(esc('éé', { style: 'css' })).toBe('\\e9\\e9');
  });

  it('turns empty input into empty output', () => {
    expect(esc('')).toBe('');
  });
});

describe('unescaping', () => {
  it('round-trips every style and scope', () => {
    const text = 'Grüße & \\ “quotes” 日本 👩🏽‍💻 a1 f\t\n';
    for (const style of STYLES) {
      for (const scope of ['nonAscii', 'all'] as const) {
        for (const uppercase of [false, true]) {
          const escaped = esc(text, { style, scope, uppercase });
          expect(unescapeText(escaped, style)).toEqual({ output: text });
        }
      }
    }
  });

  it('reads both JavaScript forms in either style', () => {
    expect(unescapeText('\\u0048\\u{69} \\uD83D\\uDE00', 'js').output).toBe('Hi 😀');
    expect(unescapeText('\\u{0}', 'es6').output).toBe('\u0000');
  });

  it('reads HTML numeric references with or without the semicolon', () => {
    expect(unescapeText('&#72;&#x69;&#X21 &#128512;', 'htmlHex').output).toBe('Hi! 😀');
  });

  it('reads CSS escapes, including the terminating space and escaped punctuation', () => {
    expect(unescapeText('\\48 \\69\\21  \\"x\\"', 'css').output).toBe('Hi! "x"');
    expect(unescapeText('\\00004a', 'css').output).toBe('J');
  });

  it('reads escapes padded with many leading zeros, as HTML and JavaScript allow', () => {
    expect(unescapeText('&#0000000072;&#x0000000069;', 'htmlDec')).toEqual({ output: 'Hi' });
    expect(unescapeText('\\u{00000000041}', 'es6')).toEqual({ output: 'A' });
  });

  it('replaces escapes that name no valid character and says how many', () => {
    expect(unescapeText('a\\uD83Db', 'js')).toEqual({
      output: 'a�b',
      note: 'One escape does not name a valid character and was replaced with �.',
      tone: 'warn',
    });
    const result = unescapeText('&#0;&#xD800;&#x110000;&#99999999999;', 'htmlDec');
    expect(result.output).toBe('�'.repeat(4));
    expect(result.note).toBe('4 escapes do not name valid characters and were replaced with �.');
    expect(unescapeText('\\u{110000}', 'es6').output).toBe('�');
  });

  it('says when it found nothing to unescape', () => {
    expect(unescapeText('plain text', 'css')).toEqual({
      output: 'plain text',
      note: 'No escapes of this style were found, so the text is unchanged.',
      tone: 'info',
    });
    expect(unescapeText('', 'js')).toEqual({ output: '' });
  });

  it('only reads the chosen family', () => {
    expect(unescapeText('&#72;', 'js').output).toBe('&#72;');
    expect(unescapeText('\\u0048', 'htmlDec').output).toBe('\\u0048');
  });

  it('handles a large input', () => {
    const text = 'é😀a'.repeat(200_000);
    const escaped = convertEscapes(text, base).output;
    expect(convertEscapes(escaped, { ...base, mode: 'decode' }).output).toBe(text);
  });
});
