import { describe, expect, it } from 'vitest';
import { addPrefixSuffix } from './logic';
import type { Options } from './options';
import { s } from './strings';

const BASE: Options = { prefix: '"', suffix: '",', skipBlank: true, trim: false, escapes: true };

const run = (text: string, options: Partial<Options> = {}) =>
  addPrefixSuffix(text, { ...BASE, ...options });

describe('adding a prefix and a suffix', () => {
  it('quotes each line as a list item by default', () => {
    expect(run('apples\npears\nplums')).toEqual({
      output: '"apples",\n"pears",\n"plums",',
      changed: 3,
    });
  });

  it('adds only a prefix or only a suffix', () => {
    expect(run('a\nb', { prefix: '- ', suffix: '' }).output).toBe('- a\n- b');
    expect(run('a\nb', { prefix: '', suffix: ';' }).output).toBe('a;\nb;');
  });

  it('leaves blank lines alone, or treats them like any other', () => {
    expect(run('a\n\n  \nb').output).toBe('"a",\n\n  \n"b",');
    expect(run('a\n\nb', { skipBlank: false }).output).toBe('"a",\n"",\n"b",');
  });

  it('trims each line first when asked', () => {
    expect(run('  a  \n\tb\t', { trim: true }).output).toBe('"a",\n"b",');
    expect(run('  a  \n   \nb', { trim: true }).output).toBe('"a",\n\n"b",');
    expect(run('  a  ', { prefix: '', suffix: '', trim: true }).output).toBe('a');
  });

  it('reads escapes, or keeps the characters as typed', () => {
    expect(run('a', { prefix: '\\t', suffix: '\\n' }).output).toBe('\ta\n');
    expect(run('a', { prefix: '\\\\', suffix: '' }).output).toBe('\\a');
    expect(run('a', { prefix: '\\t', suffix: '', escapes: false }).output).toBe('\\ta');
  });

  it('keeps line endings and a final newline', () => {
    expect(run('a\r\nb\r\n').output).toBe('"a",\r\n"b",\r\n');
  });

  it("writes an escaped line break in the text's own line ending", () => {
    expect(run('a\r\nb', { prefix: '', suffix: '\\n' }).output).toBe('a\r\n\r\nb\r\n');
  });

  it('handles Unicode on both sides', () => {
    expect(run('café\n日本\n👩‍👩‍👧', { prefix: '«', suffix: '» 🍎' }).output).toBe(
      '«café» 🍎\n«日本» 🍎\n«👩‍👩‍👧» 🍎',
    );
  });

  it('treats prefixes that look special as plain text', () => {
    expect(run('x', { prefix: '$&$1', suffix: '__proto__' }).output).toBe('$&$1x__proto__');
  });

  it('handles empty input and a very large list', () => {
    expect(run('')).toEqual({ output: '', changed: 0 });
    const many = Array.from({ length: 200_000 }, (_, i) => `item${i}`).join('\n');
    const result = run(many);
    expect(result.changed).toBe(200_000);
    expect(result.output.endsWith('"item199999",')).toBe(true);
  });

  it('asks for something to add when both are empty', () => {
    expect(() => run('a', { prefix: '', suffix: '' })).toThrow(s.nothingToAdd);
  });

  it('counts only lines that changed', () => {
    expect(s.changed(0)).toBe('There were no lines to change.');
    expect(s.changed(1)).toBe('Changed 1 line.');
  });
});
