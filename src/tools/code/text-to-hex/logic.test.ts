import { describe, expect, it } from 'vitest';
import { convertText, type Options } from './logic';

/* The number parsing and UTF-8 checks are tested in src/engines/byte-codec. */

const base: Options = {
  mode: 'encode',
  format: 'hex',
  units: 'bytes',
  separator: 'space',
  prefix: false,
  uppercase: false,
};
const run = (input: string, options: Partial<Options> = {}) =>
  convertText(input, { ...base, ...options });

describe('text to numbers', () => {
  it('writes UTF-8 bytes in hex', () => {
    expect(run('Hello').output).toBe('48 65 6c 6c 6f');
    expect(run('é😀').output).toBe('c3 a9 f0 9f 98 80');
    expect(run('日本').output).toBe('e6 97 a5 e6 9c ac');
  });

  it('applies separator, prefix and case', () => {
    expect(run('Hi', { separator: 'comma', prefix: true, uppercase: true }).output).toBe(
      '0x48, 0x69',
    );
    expect(run('Hi', { separator: 'none' })).toEqual({ output: '4869' });
    expect(run('Hi', { separator: 'newline' }).output).toBe('48\n69');
  });

  it('writes binary, octal and decimal bytes at their fixed widths', () => {
    expect(run('\n!', { format: 'binary' }).output).toBe('00001010 00100001');
    expect(run('\n!', { format: 'octal', prefix: true }).output).toBe('0o012 0o041');
    expect(run('Hé', { format: 'decimal' }).output).toBe('72 195 169');
  });

  it('gives one code point per character when asked', () => {
    expect(run('Hé😀', { units: 'codepoints' }).output).toBe('0048 00e9 1f600');
    expect(run('Hé😀', { units: 'codepoints', format: 'decimal' }).output).toBe('72 233 128512');
  });

  it('warns when numbers without separators could not be read back', () => {
    expect(run('Hi', { format: 'decimal', separator: 'none' }).note).toMatch(/cannot be read back/);
    expect(run('Hi', { units: 'codepoints', separator: 'none' }).note).toMatch(/cannot be read/);
    expect(
      run('Hi', { units: 'codepoints', separator: 'none', prefix: true }).note,
    ).toBeUndefined();
    expect(run('H', { format: 'decimal', separator: 'none' }).note).toBeUndefined();
  });

  it('turns empty input into empty output', () => {
    expect(run('')).toEqual({ output: '' });
  });

  it('converts a large text quickly', () => {
    const text = 'x'.repeat(1024 * 1024);
    expect(run(text, { format: 'binary' }).output.length).toBe(9 * 1024 * 1024 - 1);
  });
});

describe('numbers to text', () => {
  const decode = { mode: 'decode' } as const;

  it('round-trips Unicode through every format and unit', () => {
    const text = 'Grüße, мир! 😀 日本\n\t';
    for (const format of ['hex', 'binary', 'octal', 'decimal'] as const) {
      for (const units of ['bytes', 'codepoints'] as const) {
        for (const prefix of [false, true]) {
          const encoded = run(text, { format, units, prefix }).output;
          expect(run(encoded, { ...decode, format, units }).output).toBe(text);
        }
      }
    }
  });

  it('reads pasted hex in common shapes', () => {
    expect(run('48 65 6C 6C 6F', decode).output).toBe('Hello');
    expect(run('0x48,0x69', decode).output).toBe('Hi');
    expect(run('%E2%9C%93', decode).output).toBe('✓');
  });

  it('flags bytes that are not valid UTF-8', () => {
    expect(run('41 ff 42', decode)).toEqual({
      output: 'A�B',
      note: 'One byte sequence is not valid UTF-8 and is shown as �. It starts at byte 1.',
    });
    expect(run('c3 41 80', decode).note).toBe(
      '2 byte sequences are not valid UTF-8 and are shown as �. The first starts at byte 0.',
    );
  });

  it('reports a value that is not a number of the chosen base', () => {
    expect(() => run('72 1o1', { ...decode, format: 'decimal' })).toThrow(
      '“1o1” is not a decimal number.',
    );
    expect(() => run('300', { ...decode, format: 'decimal' })).toThrow(/larger than one byte/);
  });

  it('turns blank input into empty text', () => {
    expect(run('   ', decode)).toEqual({ output: '' });
  });
});
