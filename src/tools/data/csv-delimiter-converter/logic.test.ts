import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { convertDelimiter } from './logic';
import type { Options } from './options';

const base: Options = { from: 'auto', to: 'comma', quoteAll: false, lineEnding: 'lf' };
const convert = (input: string, options: Partial<Options> = {}) =>
  convertDelimiter(input, { ...base, ...options });

describe('convertDelimiter', () => {
  it('turns semicolon data into comma data, quoting cells that now contain commas', () => {
    const result = convert('Artikel;Preis\nZucker, weiß;1,15\n"Kaffee; gemahlen";8,49');
    expect(result.output).toBe('Artikel,Preis\n"Zucker, weiß","1,15"\nKaffee; gemahlen,"8,49"');
    expect(result.summary).toBe('3 rows converted from semicolon-separated to comma-separated.');
    expect(result.tone).toBe('ok');
  });

  it('writes tabs, and TSV back to CSV', () => {
    expect(convert('a,b\n"x, y",z', { to: 'tab' }).output).toBe('a\tb\nx, y\tz');
    expect(convert('a\tb\n"q""uote"\t2', { from: 'tab' }).output).toBe('a,b\n"q""uote",2');
  });

  it('writes pipes and honours an explicit source delimiter', () => {
    expect(convert('a;b|c', { from: 'semicolon', to: 'pipe' }).output).toBe('a|"b|c"');
  });

  it('quotes every field and uses CRLF on request', () => {
    expect(convert('a,b\n1,', { to: 'semicolon', quoteAll: true, lineEnding: 'crlf' }).output).toBe(
      '"a";"b"\r\n"1";""',
    );
  });

  it('says so when the data already uses the target delimiter', () => {
    expect(convert('a,b\n1,2').summary).toBe(
      '2 rows rewritten; the input was already comma-separated.',
    );
  });

  it('keeps Unicode, line breaks inside fields and a __proto__ cell', () => {
    expect(convert('名前\t備考\n"😀\nline"\t__proto__', { to: 'comma' }).output).toBe(
      '名前,備考\n"😀\nline",__proto__',
    );
  });

  it('drops blank lines and a byte order mark', () => {
    expect(convert('﻿a;b\n\n1;2\n').output).toBe('a,b\n1,2');
  });

  it('warns about misplaced quotes but still converts', () => {
    const result = convert('size;note\n5";"ok"x');
    expect(result.output).toBe('size,note\n"5""","""ok""x"');
    expect(result.tone).toBe('warn');
    expect(result.summary).toBe(
      '2 rows converted from semicolon-separated to comma-separated. 2 misplaced quotes kept as ordinary characters; the first is on line 2.',
    );
  });

  it('refuses an unclosed quote with its position', () => {
    try {
      convert('a,b\n1,"open');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      expect((error as ToolError).message).toBe(
        'A quoted field is never closed, so the rest of the data would end up in one cell.',
      );
      expect((error as ToolError).detail).toBe(
        'The quote opens on line 2, column 3. Add the closing quote and try again.',
      );
    }
  });

  it('refuses input with only blank lines', () => {
    expect(() => convert('\n\r\n')).toThrow(
      'There are no rows to convert: the input has only blank lines.',
    );
  });

  it('converts a large file', () => {
    const input = 'id;name;amount\n' + '17;"Rossi; Ltd";3,5\n'.repeat(50_000);
    const result = convert(input, { to: 'tab' });
    expect(result.output.split('\n')).toHaveLength(50_001);
    expect(result.output.endsWith('17\tRossi; Ltd\t3,5')).toBe(true);
  });
});
