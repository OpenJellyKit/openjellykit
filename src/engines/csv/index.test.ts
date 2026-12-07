import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  csvToJson,
  jsonToCsv,
  looksLikeFormula,
  uniqueHeaders,
  type CsvReadOptions,
  type CsvWriteOptions,
} from './index';

const read: CsvReadOptions = { delimiter: 'auto', header: true, detectTypes: false };
const write: CsvWriteOptions = { delimiter: 'auto', header: true, escapeFormulas: true };

async function parse(csv: string, options: Partial<CsvReadOptions> = {}): Promise<unknown> {
  return JSON.parse((await csvToJson(csv, { ...read, ...options })).output);
}

describe('csvToJson', () => {
  it('converts rows to objects keyed by the header, and reports their shape', async () => {
    const result = await csvToJson('name,age\nAda,36\nLinus,54', read);
    expect(JSON.parse(result.output)).toEqual([
      { name: 'Ada', age: '36' },
      { name: 'Linus', age: '54' },
    ]);
    expect(result).toMatchObject({ rows: 2, columns: 2, delimiter: 'comma', ragged: 0 });
  });

  it('keeps values as text by default so leading zeros survive', async () => {
    expect(await parse('zip,phone\n01234,0044123')).toEqual([{ zip: '01234', phone: '0044123' }]);
  });

  it('detects numbers and booleans on request', async () => {
    expect(await parse('n,ok,text\n42,true,hi\n-3.5,false,', { detectTypes: true })).toEqual([
      { n: 42, ok: true, text: 'hi' },
      { n: -3.5, ok: false, text: null },
    ]);
  });

  it('follows RFC 4180 quoting: delimiters, doubled quotes and line breaks inside fields', async () => {
    const csv = 'id,note\n1,"Hello, world"\n2,"She said ""hi"""\n3,"line one\nline two"';
    expect(await parse(csv)).toEqual([
      { id: '1', note: 'Hello, world' },
      { id: '2', note: 'She said "hi"' },
      { id: '3', note: 'line one\nline two' },
    ]);
  });

  it('detects semicolons, tabs and pipes, and names what it found', async () => {
    expect((await csvToJson('a;b\n1;2', read)).delimiter).toBe('semicolon');
    expect((await csvToJson('a\tb\n1\t2', read)).delimiter).toBe('tab');
    expect((await csvToJson('a|b\n1|2', read)).delimiter).toBe('pipe');
    expect(await parse('a|b\n1|2')).toEqual([{ a: '1', b: '2' }]);
  });

  it('respects an explicit delimiter', async () => {
    expect(await parse('a;b,c\n1;2,3', { delimiter: 'semicolon' })).toEqual([
      { a: '1', 'b,c': '2,3' },
    ]);
  });

  it('returns arrays, and no column count, when there is no header row', async () => {
    const result = await csvToJson('1,2\n3,4', { ...read, header: false });
    expect(JSON.parse(result.output)).toEqual([
      ['1', '2'],
      ['3', '4'],
    ]);
    expect(result).toMatchObject({ rows: 2, columns: null });
  });

  it('skips blank lines and strips a byte order mark and CRLF endings', async () => {
    expect(await parse('﻿a,b\r\n1,2\r\n\r\n3,4\r\n')).toEqual([
      { a: '1', b: '2' },
      { a: '3', b: '4' },
    ]);
  });

  it('fills short rows, drops extras, and counts them', async () => {
    const result = await csvToJson('a,b,c\n1,2\n1,2,3,4', read);
    expect(JSON.parse(result.output)).toEqual([
      { a: '1', b: '2', c: '' },
      { a: '1', b: '2', c: '3' },
    ]);
    expect(result.ragged).toBe(2);
  });

  it('renames blank and duplicate headers', async () => {
    expect(uniqueHeaders(['id', '', 'id', ' id '])).toEqual(['id', 'column_2', 'id_2', 'id_3']);
    expect(await parse('x,x\n1,2')).toEqual([{ x: '1', x_2: '2' }]);
  });

  it('keeps a column named after an object property, in header order', async () => {
    const result = await csvToJson('name,__proto__,2024,constructor\nann,x,y,z', read);
    expect(result.output).toBe(
      '[\n  {\n    "name": "ann",\n    "__proto__": "x",\n    "2024": "y",\n    "constructor": "z"\n  }\n]',
    );
    expect(result.columns).toBe(4);
  });

  it('keeps a row of empty fields, which is a record, not a blank line', async () => {
    const result = await csvToJson('a,b\n,\n1,2', read);
    expect(JSON.parse(result.output)).toEqual([
      { a: '', b: '' },
      { a: '1', b: '2' },
    ]);
    expect(result.rows).toBe(2);
  });

  it('never renames a duplicate to a name another column already has', () => {
    expect(uniqueHeaders(['x', 'x', 'x_2'])).toEqual(['x', 'x_2', 'x_2_2']);
    expect(uniqueHeaders(['', 'column_1'])).toEqual(['column_1', 'column_1_2']);
  });

  it('leaves the header, dates and whole numbers past 2^53 as text when detecting types', async () => {
    expect(
      await parse('007,when,big\n007,2024-03-01T09:00:00+02:00,12345678901234567890', {
        detectTypes: true,
      }),
    ).toEqual([{ '007': 7, when: '2024-03-01T09:00:00+02:00', big: '12345678901234567890' }]);
  });

  it('rejects empty input', async () => {
    await expect(csvToJson('  \n ', read)).rejects.toThrow(
      expect.objectContaining({ name: 'ToolError', message: 'There is no CSV to convert.' }),
    );
  });

  it('rejects broken quoting and says which row', async () => {
    const failure = await csvToJson('a,b\n"unterminated,2', read).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ToolError);
    expect((failure as ToolError).message).toBe('This CSV has a quoting problem.');
    expect((failure as ToolError).detail).toMatch(/\(row \d+\)$/);
  });
});

describe('jsonToCsv', () => {
  it('writes objects with the union of keys in first-seen order', async () => {
    const result = await jsonToCsv('[{"a":1,"b":2},{"b":3,"c":4}]', write);
    expect(result).toEqual({ output: 'a,b,c\n1,2,\n,3,4', rows: 2, columns: 3, escaped: 0 });
  });

  it('quotes fields that need it', async () => {
    const result = await jsonToCsv('[{"note":"Hello, \\"world\\"\\nnext"}]', write);
    expect(result.output).toBe('note\n"Hello, ""world""\nnext"');
  });

  it('serialises nested values as JSON and blanks out nulls', async () => {
    const result = await jsonToCsv('[{"tags":["a","b"],"meta":{"k":1},"gone":null}]', write);
    expect(result.output).toBe('tags,meta,gone\n"[""a"",""b""]","{""k"":1}",');
  });

  it('accepts arrays of arrays and a single object', async () => {
    expect(await jsonToCsv('[[1,"x"],[2,"y"]]', write)).toEqual({
      output: '1,x\n2,y',
      rows: 2,
      columns: null,
      escaped: 0,
    });
    expect((await jsonToCsv('{"a":1,"b":true}', write)).output).toBe('a,b\n1,true');
  });

  it('can omit the header and use another delimiter', async () => {
    expect((await jsonToCsv('[{"a":1,"b":2}]', { ...write, header: false })).output).toBe('1,2');
    expect((await jsonToCsv('[{"a":1,"b":2}]', { ...write, delimiter: 'tab' })).output).toBe(
      'a\tb\n1\t2',
    );
  });

  it('rejects invalid, scalar, empty and mixed JSON, each with its own message', async () => {
    await expect(jsonToCsv(' ', write)).rejects.toThrow('There is no JSON to convert.');
    await expect(jsonToCsv('{oops', write)).rejects.toThrow('That is not valid JSON.');
    await expect(jsonToCsv('42', write)).rejects.toThrow(
      expect.objectContaining({
        message: 'This JSON cannot be laid out as a table.',
        detail: 'Provide an array of objects, an array of arrays, or a single object.',
      }),
    );
    await expect(jsonToCsv('[]', write)).rejects.toThrow(
      'The JSON array is empty, so there are no rows to write.',
    );
    await expect(jsonToCsv('[{"a":1},[2]]', write)).rejects.toThrow(
      expect.objectContaining({
        detail: 'Every item in the array must be an object, or every item must be an array.',
      }),
    );
  });
});

describe('jsonToCsv keeps what it was given', () => {
  it('copies numbers digit for digit, so long ids are not rounded', async () => {
    expect((await jsonToCsv('[{"id":12345678901234567890,"x":1.10}]', write)).output).toBe(
      'id,x\n12345678901234567890,1.10',
    );
  });

  it('keeps keys in the order written, and object-property names as ordinary columns', async () => {
    expect(
      (await jsonToCsv('[{"name":"a","2024":1,"__proto__":2},{"constructor":3}]', write)).output,
    ).toBe('name,2024,__proto__,constructor\na,1,2,\n,,,3');
  });

  it('prefixes text a spreadsheet would run, counts it, and leaves signed numbers alone', async () => {
    const json = '[{"=x":"=SUM(A1)","n":"-5","at":"@cmd","v":-3}]';
    expect(await jsonToCsv(json, write)).toEqual({
      output: "'=x,n,at,v\n'=SUM(A1),-5,'@cmd,-3",
      rows: 1,
      columns: 4,
      escaped: 3,
    });
    expect((await jsonToCsv(json, { ...write, escapeFormulas: false })).output).toBe(
      '=x,n,at,v\n=SUM(A1),-5,@cmd,-3',
    );
    expect(looksLikeFormula('+44 20')).toBe(true);
    expect(looksLikeFormula('+3,20')).toBe(false);
  });
});

describe('round trip', () => {
  it('survives CSV to JSON and back', async () => {
    const csv = 'name,quote\nAda,"Hello, ""world"""\nLinus,plain';
    const json = (await csvToJson(csv, read)).output;
    expect((await jsonToCsv(json, write)).output).toBe(csv);
  });

  it('pads earlier rows when later objects introduce new columns, including after empty objects', async () => {
    expect(await jsonToCsv('[{},{"a":1,"b":2}]', write)).toEqual({
      output: 'a,b\n,\n1,2',
      rows: 2,
      columns: 2,
      escaped: 0,
    });
    expect((await jsonToCsv('[{}]', write)).output).toBe('');
    expect((await jsonToCsv('[{},{}]', write)).output).toBe('\n');
  });

  it('keeps the last value of repeated keys without double-counting formula escapes, and quotes edge spaces', async () => {
    expect(await jsonToCsv('[{"a":"=SUM(1)","a":" ok "}]', write)).toEqual({
      output: 'a\n" ok "',
      rows: 1,
      columns: 1,
      escaped: 0,
    });
  });
});
