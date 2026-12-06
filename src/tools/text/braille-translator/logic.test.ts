import { describe, expect, it } from 'vitest';
import { cell, cells, LETTERS } from './cells';
import { decodeBraille, encodeBraille, translate } from './logic';
import type { Options } from './options';

const encode: Options = { direction: 'encode', capitals: 'mark' };
const decode: Options = { ...encode, direction: 'decode' };
const braille = (text: string) => encodeBraille(text).output;
const text = (cellsText: string) => decodeBraille(cellsText).output;

describe('cells', () => {
  it('builds Unicode patterns from dot numbers', () => {
    expect(cell('1')).toBe('⠁');
    expect(cell('123456')).toBe('⠿');
    expect(cell('')).toBe('⠀');
    expect(cell('3456')).toBe('⠼');
    expect(cells('456 34')).toBe('⠸⠌');
  });

  it('has the standard alphabet', () => {
    expect(LETTERS.join('')).toBe('⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵');
  });
});

describe('text to Braille', () => {
  it('matches known answers', () => {
    expect(braille('hello')).toBe('⠓⠑⠇⠇⠕');
    expect(braille('the')).toBe('⠞⠓⠑');
    expect(braille('Hello, world!')).toBe('⠠⠓⠑⠇⠇⠕⠂ ⠺⠕⠗⠇⠙⠖');
    expect(braille('x-ray')).toBe('⠭⠤⠗⠁⠽');
  });

  it('marks capitals, with one sign for a word in capitals', () => {
    expect(braille('NASA')).toBe('⠠⠠⠝⠁⠎⠁');
    expect(braille('McDonald')).toBe('⠠⠍⠉⠠⠙⠕⠝⠁⠇⠙');
    expect(braille('I am OK')).toBe('⠠⠊ ⠁⠍ ⠠⠠⠕⠅');
    expect(braille('"USA"')).toBe('⠦⠠⠠⠥⠎⠁⠴');
    expect(encodeBraille('Hello NASA', 'ignore').output).toBe('⠓⠑⠇⠇⠕ ⠝⠁⠎⠁');
  });

  it('writes numbers with the number sign', () => {
    expect(braille('123')).toBe('⠼⠁⠃⠉');
    expect(braille('1234567890')).toBe('⠼⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚');
    expect(braille('3.14')).toBe('⠼⠉⠲⠁⠙');
    expect(braille('1,000')).toBe('⠼⠁⠂⠚⠚⠚');
    expect(braille('3-4')).toBe('⠼⠉⠤⠼⠙');
  });

  it('separates a number from a following letter a to j', () => {
    expect(braille('2b')).toBe('⠼⠃⠰⠃');
    expect(braille('1st')).toBe('⠼⠁⠎⠞');
    expect(braille('3D')).toBe('⠼⠉⠠⠙');
    expect(braille('5.a')).toBe('⠼⠑⠲⠰⠁');
  });

  it('writes punctuation and quotation marks', () => {
    expect(braille('"Hi?"')).toBe('⠦⠠⠓⠊⠦⠴');
    expect(braille('(a/b)')).toBe('⠐⠣⠁⠸⠌⠃⠐⠜');
    expect(braille('a; b: c')).toBe('⠁⠆ ⠃⠒ ⠉');
    expect(braille('don’t')).toBe('⠙⠕⠝⠄⠞');
    expect(braille('@#%&*+=$')).toBe('⠈⠁⠸⠹⠨⠴⠈⠯⠐⠔⠐⠖⠐⠶⠈⠎');
    expect(braille('a – b')).toBe('⠁ ⠠⠤ ⠃');
  });

  it('keeps whitespace and line breaks', () => {
    expect(braille('a  b\n\tc\r\nd')).toBe('⠁  ⠃\n\t⠉\r\n⠙');
    expect(braille('')).toBe('');
  });

  it('writes accented letters as plain ones and says so', () => {
    const result = translate('Café', encode);
    expect(result.output).toBe('⠠⠉⠁⠋⠑');
    expect(result.notice).toEqual({
      tone: 'info',
      text: '1 accented letter written as the plain letter: “é”',
    });
    expect(braille('CAFÉ')).toBe('⠠⠠⠉⠁⠋⠑');
    expect(braille('café')).toBe('⠉⠁⠋⠑');
  });

  it('keeps characters it has no sign for, and lists them', () => {
    const result = translate('a € 日 😀', encode);
    expect(result.output).toBe('⠁ € 日 😀');
    expect(result.notice).toEqual({
      tone: 'warn',
      text: '3 characters with no grade 1 Braille sign kept as written: “€” “日” “😀”',
    });
  });
});

describe('Braille to text', () => {
  it('matches known answers', () => {
    expect(text('⠓⠑⠇⠇⠕')).toBe('hello');
    expect(text('⠠⠓⠑⠇⠇⠕⠂ ⠺⠕⠗⠇⠙⠖')).toBe('Hello, world!');
    expect(text('⠠⠠⠝⠁⠎⠁ ⠗⠕⠉⠅⠎')).toBe('NASA rocks');
    expect(text('⠼⠁⠃⠉')).toBe('123');
  });

  it('reads numbers and the end of numeric mode', () => {
    expect(text('⠼⠉⠲⠁⠙')).toBe('3.14');
    expect(text('⠼⠃⠰⠃')).toBe('2b');
    expect(text('⠼⠁⠎⠞')).toBe('1st');
    expect(text('⠼⠉⠠⠙')).toBe('3D');
    expect(text('⠼⠁ ⠁')).toBe('1 a');
  });

  it('tells a question mark from an opening quote by position', () => {
    expect(text('⠦⠠⠓⠊⠦⠴')).toBe('"Hi?"');
    expect(text('⠐⠣⠦⠁⠴⠐⠜')).toBe('("a")');
  });

  it('reads the braille blank as a space and keeps other text', () => {
    expect(text('⠁⠀⠃')).toBe('a b');
    expect(text('⠁ x ⠃\n⠉')).toBe('a x b\nc');
  });

  it('marks cells it does not know', () => {
    const result = translate('⠁⠿⠃⣿', decode);
    expect(result.output).toBe('a�b�');
    expect(result.notice).toEqual({
      tone: 'warn',
      text: '2 cells not recognised, shown as �: “⠿” “⣿”',
    });
  });

  it('round-trips what it writes', () => {
    const samples = [
      'Hello, World! The NEW cafe opens at 9:30 on 12 May.',
      'x-ray (2b) or 3D? "USA" is 1,000.5 km/h & 50% = $3.',
      'I said: "Don\'t!" — then left.',
    ];
    for (const sample of samples) expect(text(braille(sample))).toBe(sample);
  });

  it('copes with very large input', () => {
    const big = 'The Quick brown FOX jumps over 12 lazy dogs. '.repeat(20_000);
    const start = performance.now();
    const written = braille(big);
    expect(text(written)).toBe(big);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
