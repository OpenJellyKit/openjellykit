import { describe, expect, it } from 'vitest';
import { convertCodePoints, type Options } from './logic';

const base: Options = { mode: 'encode', separator: 'space', uppercase: true };
const run = (input: string, options: Partial<Options> = {}) =>
  convertCodePoints(input, { ...base, ...options });

describe('text to code points', () => {
  it('writes U+ notation with at least four digits', () => {
    expect(run('Hi')).toBe('U+0048 U+0069');
    expect(run('é€')).toBe('U+00E9 U+20AC');
  });

  it('gives one code point for an astral character, not two surrogates', () => {
    expect(run('😀')).toBe('U+1F600');
    expect(run('𝄞')).toBe('U+1D11E');
    expect(run('\u{10FFFF}')).toBe('U+10FFFF');
  });

  it('splits combined emoji and accents into their parts', () => {
    // woman, skin tone, zero-width joiner, laptop
    expect(run('👩🏽‍💻')).toBe('U+1F469 U+1F3FD U+200D U+1F4BB');
    // e followed by a combining acute accent
    expect(run('é')).toBe('U+0065 U+0301');
  });

  it('applies separator and case', () => {
    expect(run('é\n', { separator: 'comma', uppercase: false })).toBe('U+00e9, U+000a');
    expect(run('ab', { separator: 'newline' })).toBe('U+0061\nU+0062');
  });

  it('returns nothing for empty input', () => {
    expect(run('')).toBe('');
  });
});

describe('code points to text', () => {
  const decode = { mode: 'decode' } as const;

  it('reads the common notations', () => {
    expect(run('U+0048 U+0069', decode)).toBe('Hi');
    expect(run('u+1f600,0x41\ne9', decode)).toBe('😀Aé');
    expect(run('\\u{1F600}\\u0041', decode)).toBe('😀A');
    expect(run('U+0048U+0069', decode)).toBe('Hi');
  });

  it('round-trips any text', () => {
    const text = 'Grüße, мир! 👩🏽‍💻 日本 \t\n\u0000';
    for (const separator of ['space', 'comma', 'newline'] as const) {
      expect(run(run(text, { separator }), decode)).toBe(text);
    }
  });

  it('round-trips a large text', () => {
    const text = 'a😀'.repeat(200_000);
    expect(run(run(text), decode)).toBe(text);
  });

  it('refuses surrogates, values out of range and non-hex', () => {
    expect(() => run('U+D83D U+DE00', decode)).toThrow(/surrogate/);
    expect(() => run('U+110000', decode)).toThrow(
      '“110000” is beyond the last Unicode code point (10FFFF).',
    );
    expect(() => run('U+00G1', decode)).toThrow('“00G1” is not a hexadecimal number.');
  });

  it('returns nothing for blank input', () => {
    expect(run('  \n', decode)).toBe('');
  });
});
