import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { decodeBytes, MAX_LISTED, scanUtf8, validateCsv, type Decoded } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { delimiter: 'auto', header: true };
const pasted = (text: string): Decoded => ({ text, encoding: 'text', invalid: null });
const validate = (text: string, options: Partial<Options> = {}) =>
  validateCsv(pasted(text), { ...base, ...options });
const lines = (text: string, options: Partial<Options> = {}) =>
  validate(text, options).problems.map((problem) => [
    problem.line,
    problem.severity,
    problem.message,
  ]);

describe('validateCsv', () => {
  it('passes a clean file', () => {
    const result = validate('name,age\nAda,36\n"Lin, Mei",41');
    expect(result.problems).toEqual([]);
    expect(result.readout.summary).toEqual({
      tone: 'ok',
      text: 'No problems found in 2 rows of 2 columns.',
    });
    expect(result.dataRows).toBe(2);
  });

  it('reports rows with the wrong number of fields, by starting line', () => {
    expect(lines('a,b,c\n1,2\n"x\ny",2,3\n4,5,6,7')).toEqual([
      [2, 'error', '2 fields instead of 3.'],
      [5, 'error', '4 fields instead of 3.'],
    ]);
  });

  it('compares with the most common width when there is no header', () => {
    expect(lines('1,2\n3,4,5\n6,7', { header: false })).toEqual([
      [2, 'error', '3 fields instead of 2.'],
    ]);
    expect(validate('1,2\n3,4', { header: false }).dataRows).toBe(2);
  });

  it('reports blank, duplicate and padded header names', () => {
    expect(lines('id, name ,,id,ID')).toEqual([
      [1, 'warning', s.spacedHeader(' name ', 2)],
      [1, 'error', s.blankHeader(3)],
      [1, 'error', s.duplicateHeader('id', [1, 4])],
    ]);
  });

  it('reports quoting faults with their columns', () => {
    expect(lines('a,b\n"x"y,z\n1,5" pipe\n2,"open')).toEqual([
      [2, 'warning', s.stray(4)],
      [3, 'warning', s.bare(4)],
      [4, 'error', s.unclosed(3)],
    ]);
  });

  it('reports mixed line endings once, for the whole file', () => {
    const result = validate('a,b\r\n1,2\n3,4');
    expect(result.problems).toEqual([{ line: null, severity: 'warning', message: s.mixedEndings }]);
    expect(result.readout.summary?.text).toBe('1 warning found.');
  });

  it('finds replacement characters, mis-decoded text and NUL characters by line', () => {
    expect(lines('a,b\nCafÃ©,ok\nx��,y\nz\0,w\nItâ€™s,v')).toEqual([
      [2, 'warning', s.mojibake('Ã©')],
      [3, 'warning', s.replacement(2)],
      [4, 'error', s.nul],
      [5, 'warning', s.mojibake('â€™')],
    ]);
  });

  it('does not mistake real accented and non-Latin text for an encoding fault', () => {
    expect(lines('名前,city\nZoë,São Paulo\n😀,Ålesund\nÃO,ÂB')).toEqual([]);
  });

  it('summarises errors and warnings together and lists them in a table', () => {
    const { readout } = validate('a,a\n1"\n');
    expect(readout.summary).toEqual({ tone: 'danger', text: '2 errors and 1 warning found.' });
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table).toMatchObject({ columns: ['Line', 'Severity', 'Problem'] });
  });

  it('lists at most a fixed number of problems and says how many there are', () => {
    const text = 'a,b\n' + '1\n'.repeat(MAX_LISTED + 20);
    const { readout, problems } = validate(text);
    expect(problems).toHaveLength(MAX_LISTED + 20);
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows.length).toBe(MAX_LISTED);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.moreProblems(MAX_LISTED, MAX_LISTED + 20),
    });
  });

  it('reports the delimiter, blank lines and byte order mark', () => {
    const { readout } = validate('﻿a;b\n\n1;2');
    expect(readout.sections[0]).toMatchObject({
      kind: 'stats',
      stats: [{ value: '1' }, { value: '2' }, { value: 'Semicolon' }, { value: 'Pasted text' }],
    });
    const details = readout.sections.find((section) => section.kind === 'rows');
    expect(details).toMatchObject({
      rows: [{ value: 'LF × 2' }, { value: 'Yes' }, { value: '1' }],
    });
  });

  it('refuses blank input', () => {
    expect(() => validate('\n\n')).toThrow(ToolError);
    expect(() => validate('\n\n')).toThrow(s.noRows);
  });

  it('checks a large file quickly', () => {
    const text = 'id,name,note\n' + '1,"Ada","x, y"\n'.repeat(100_000);
    const started = Date.now();
    expect(validate(text).problems).toEqual([]);
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('checks a one-line file of many repeated names quickly', () => {
    const started = Date.now();
    const result = validate(Array<string>(100_000).fill('0').join(','));
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]?.severity).toBe('error');
    expect(Date.now() - started).toBeLessThan(3000);
  });
});

describe('scanUtf8', () => {
  const bytes = (...values: number[]) => new Uint8Array(values);

  it('accepts valid UTF-8, including four-byte characters', () => {
    expect(scanUtf8(new TextEncoder().encode('a,é\n日本,😀'))).toBeNull();
  });

  it('counts invalid sequences and gives the line of the first', () => {
    // "Caf\xe9" in Windows-1252 on line 2, a lone continuation byte on line 3.
    expect(scanUtf8(bytes(0x61, 0x0a, 0x43, 0x61, 0x66, 0xe9, 0x0d, 0x0a, 0x80))).toEqual({
      count: 2,
      line: 2,
    });
  });

  it('rejects overlong forms, surrogates and truncated sequences', () => {
    expect(scanUtf8(bytes(0xc0, 0xaf))?.count).toBe(2);
    expect(scanUtf8(bytes(0xed, 0xa0, 0x80))?.count).toBe(3);
    expect(scanUtf8(bytes(0xf0, 0x9f, 0x98))?.count).toBe(3);
    expect(scanUtf8(bytes(0xe0, 0x80, 0x80))?.count).toBe(3);
  });

  it('counts a lone CR as a line break', () => {
    expect(scanUtf8(bytes(0x61, 0x0d, 0x62, 0x0d, 0xff))).toEqual({ count: 1, line: 3 });
  });
});

describe('decodeBytes', () => {
  it('decodes UTF-8 and keeps the byte order mark for the reader', () => {
    const decoded = decodeBytes(new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0x2c, 0x62]));
    expect(decoded).toEqual({ text: '﻿a,b', encoding: 'utf-8', invalid: null });
  });

  it('decodes UTF-16 in both byte orders', () => {
    expect(decodeBytes(new Uint8Array([0xff, 0xfe, 0x61, 0x00, 0x2c, 0x00]))).toMatchObject({
      text: 'a,',
      encoding: 'utf-16le',
    });
    expect(decodeBytes(new Uint8Array([0xfe, 0xff, 0x00, 0x61]))).toMatchObject({
      text: 'a',
      encoding: 'utf-16be',
    });
  });

  it('reports a Windows-1252 file as invalid UTF-8', () => {
    const decoded = decodeBytes(new Uint8Array([0x61, 0x0a, 0xe9]));
    expect(decoded.invalid).toEqual({ count: 1, line: 2 });
    expect(validateCsv(decoded, base).problems[0]).toEqual({
      line: 2,
      severity: 'error',
      message: s.invalidUtf8(1),
    });
  });
});
