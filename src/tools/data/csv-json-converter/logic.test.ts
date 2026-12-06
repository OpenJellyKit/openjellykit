import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  csvToJson,
  jsonToCsv,
  looksLikeFormula,
  uniqueHeaders,
  type CsvJsonOptions,
} from './logic';

const toJson: CsvJsonOptions = {
  direction: 'csv-to-json',
  delimiter: 'auto',
  header: true,
  detectTypes: false,
  escapeFormulas: true,
};
const toCsv: CsvJsonOptions = {
  direction: 'json-to-csv',
  delimiter: 'auto',
  header: true,
  detectTypes: false,
  escapeFormulas: true,
};

async function parse(csv: string, options: Partial<CsvJsonOptions> = {}): Promise<unknown> {
  return JSON.parse((await csvToJson(csv, { ...toJson, ...options })).output);
}

describe('csvToJson', () => {
  it('converts rows to objects keyed by the header', async () => {
    expect(await parse('name,age\nAda,36\nLinus,54')).toEqual([
      { name: 'Ada', age: '36' },
      { name: 'Linus', age: '54' },
    ]);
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

  it('handles quoted fields containing delimiters, quotes and line breaks', async () => {
    const csv = 'id,note\n1,"Hello, world"\n2,"She said ""hi"""\n3,"line one\nline two"';
    expect(await parse(csv)).toEqual([
      { id: '1', note: 'Hello, world' },
      { id: '2', note: 'She said "hi"' },
      { id: '3', note: 'line one\nline two' },
    ]);
  });

  it('auto-detects semicolons, tabs and pipes', async () => {
    expect(await parse('a;b\n1;2')).toEqual([{ a: '1', b: '2' }]);
    expect(await parse('a\tb\n1\t2')).toEqual([{ a: '1', b: '2' }]);
    expect(await parse('a|b\n1|2')).toEqual([{ a: '1', b: '2' }]);
    expect((await csvToJson('a;b\n1;2', toJson)).summary).toContain('semicolon-separated');
  });

  it('respects an explicit delimiter', async () => {
    expect(await parse('a;b,c\n1;2,3', { delimiter: 'semicolon' })).toEqual([
      { a: '1', 'b,c': '2,3' },
    ]);
  });

  it('returns arrays when there is no header row', async () => {
    expect(await parse('1,2\n3,4', { header: false })).toEqual([
      ['1', '2'],
      ['3', '4'],
    ]);
  });

  it('skips blank lines and strips a byte order mark and CRLF endings', async () => {
    expect(await parse('﻿a,b\r\n1,2\r\n\r\n3,4\r\n')).toEqual([
      { a: '1', b: '2' },
      { a: '3', b: '4' },
    ]);
  });

  it('fills short rows, drops extras, and says so', async () => {
    const result = await csvToJson('a,b,c\n1,2\n1,2,3,4', toJson);
    expect(JSON.parse(result.output)).toEqual([
      { a: '1', b: '2', c: '' },
      { a: '1', b: '2', c: '3' },
    ]);
    expect(result.summary).toMatch(/2 rows had a different number of fields/);
  });

  it('renames blank and duplicate headers', async () => {
    expect(uniqueHeaders(['id', '', 'id', ' id '])).toEqual(['id', 'column_2', 'id_2', 'id_3']);
    expect(await parse('x,x\n1,2')).toEqual([{ x: '1', x_2: '2' }]);
  });

  it('never renames a duplicate to a name another column already has', async () => {
    expect(uniqueHeaders(['x', 'x', 'x_2'])).toEqual(['x', 'x_2', 'x_2_2']);
    expect(uniqueHeaders(['x_2', 'x', 'x'])).toEqual(['x_2', 'x', 'x_3']);
    expect(uniqueHeaders(['', 'column_1'])).toEqual(['column_1', 'column_1_2']);
    expect(await parse('x,x,x_2\n1,2,3')).toEqual([{ x: '1', x_2: '2', x_2_2: '3' }]);
  });

  it('writes the same text as JSON.stringify with a two-space indent', async () => {
    const csv = 'name,note\nAda,"She said ""hi"""\nLinus,"line one\nline two"\nZoë 😀,tab\there';
    for (const detectTypes of [false, true]) {
      const { output } = await csvToJson(csv, { ...toJson, detectTypes });
      expect(output).toBe(JSON.stringify(JSON.parse(output), null, 2));
    }
    expect((await csvToJson('a,b\n1,2', toJson)).output).toBe(
      '[\n  {\n    "a": "1",\n    "b": "2"\n  }\n]',
    );
  });

  it('writes an empty array when there is a header and no rows', async () => {
    const result = await csvToJson('a,b\n', toJson);
    expect(result.output).toBe('[]');
    expect(result.summary).toBe('0 rows and 2 columns converted, comma-separated.');
  });

  it('keeps the columns in the order of the header, even when the names look like numbers', async () => {
    const result = await csvToJson('region,2024,2023\nNorth,5,4', toJson);
    expect(result.output).toBe(
      '[\n  {\n    "region": "North",\n    "2024": "5",\n    "2023": "4"\n  }\n]',
    );
    expect(result.output.indexOf('"region"')).toBeLessThan(result.output.indexOf('"2024"'));
    expect(result.output.indexOf('"2024"')).toBeLessThan(result.output.indexOf('"2023"'));
  });

  it('never applies type detection to the header row', async () => {
    const result = await csvToJson('1.50,007,1e3,true\n1.50,007,1e3,true', {
      ...toJson,
      detectTypes: true,
    });
    expect(result.output).toBe(
      '[\n  {\n    "1.50": 1.5,\n    "007": 7,\n    "1e3": 1000,\n    "true": true\n  }\n]',
    );
  });

  it('keeps a column whose name is a property of every object', async () => {
    const result = await csvToJson('__proto__,b\nx,y', toJson);
    expect(result.output).toBe('[\n  {\n    "__proto__": "x",\n    "b": "y"\n  }\n]');
    expect(result.summary).toBe('1 row and 2 columns converted, comma-separated.');
    const [record] = JSON.parse(result.output) as Record<string, unknown>[];
    expect(Object.entries(record ?? {})).toEqual([
      ['__proto__', 'x'],
      ['b', 'y'],
    ]);

    const typed = await csvToJson('__proto__,constructor,toString\n,1,2', {
      ...toJson,
      detectTypes: true,
    });
    expect(typed.output).toBe(
      '[\n  {\n    "__proto__": null,\n    "constructor": 1,\n    "toString": 2\n  }\n]',
    );
  });

  it('keeps rows whose fields are all empty and drops only blank lines', async () => {
    const result = await csvToJson('a,b\n1,2\n,\n\n3,4\n , \n', toJson);
    expect(JSON.parse(result.output)).toEqual([
      { a: '1', b: '2' },
      { a: '', b: '' },
      { a: '3', b: '4' },
      { a: ' ', b: ' ' },
    ]);
    expect(result.summary).toBe('4 rows and 2 columns converted, comma-separated.');

    expect(await parse('a,b,c\n,,', { detectTypes: true })).toEqual([
      { a: null, b: null, c: null },
    ]);
    expect(await parse('1,2\n,\n\n3,4', { header: false })).toEqual([
      ['1', '2'],
      ['', ''],
      ['3', '4'],
    ]);
  });

  it('leaves dates and timestamps exactly as written when detecting types', async () => {
    const stamps = [
      '2024-01-15T10:30:00+02:00',
      '2024-01-15T10:30:00Z',
      '2024-01-15T10:30:00.123-05:00',
      '2024-01-15T10:30Z',
      '2024-01-15',
    ];
    const result = await csvToJson(`when\n${stamps.join('\n')}`, { ...toJson, detectTypes: true });
    expect(JSON.parse(result.output)).toEqual(stamps.map((when) => ({ when })));
    for (const stamp of stamps) expect(result.output).toContain(`"when": "${stamp}"`);
  });

  it('detects every number shape and nothing that would lose digits', async () => {
    const cells: [written: string, expected: unknown][] = [
      ['42', 42],
      ['-3.5', -3.5],
      ['.5', 0.5],
      ['5.', 5],
      ['1e3', 1000],
      ['2.5E-3', 0.0025],
      [' 42 ', 42],
      ['007', 7],
      ['128.40', 128.4],
      ['9007199254740991', 9007199254740991],
      ['-9007199254740991', -9007199254740991],
      // Past 2^53 a whole number is no longer exact, so it stays text.
      ['9007199254740992', '9007199254740992'],
      ['9007199254740993', '9007199254740993'],
      ['12345678901234567890', '12345678901234567890'],
      ['-12345678901234567890', '-12345678901234567890'],
      ['1e30', '1e30'],
      ['1e400', '1e400'],
      ['true', true],
      ['TRUE', true],
      ['false', false],
      ['FALSE', false],
      ['True', 'True'],
      ['yes', 'yes'],
      ['1,5', '1,5'],
      ['1 000', '1 000'],
      ['0x1F', '0x1F'],
      ['+5', '+5'],
      ['--5', '--5'],
      ['1.2.3', '1.2.3'],
      ['NaN', 'NaN'],
      ['Infinity', 'Infinity'],
    ];
    const csv = `v\n${cells.map(([written]) => `"${written}"`).join('\n')}`;
    expect(await parse(csv, { detectTypes: true })).toEqual(
      cells.map(([, expected]) => ({ v: expected })),
    );
    expect(await parse('1,true,\n2.5,x,007', { header: false, detectTypes: true })).toEqual([
      [1, true, null],
      [2.5, 'x', 7],
    ]);
  });

  it('rejects empty input and broken quoting', async () => {
    await expect(csvToJson('  \n ', toJson)).rejects.toBeInstanceOf(ToolError);
    await expect(csvToJson('a,b\n"unterminated,2', toJson)).rejects.toThrow(/quoting problem/);
  });
});

describe('jsonToCsv', () => {
  it('writes objects with the union of keys in first-seen order', async () => {
    const result = await jsonToCsv('[{"a":1,"b":2},{"b":3,"c":4}]', toCsv);
    expect(result.output).toBe('a,b,c\n1,2,\n,3,4');
    expect(result.summary).toBe('2 rows and 3 columns written.');
  });

  it('quotes fields that need it', async () => {
    const result = await jsonToCsv('[{"note":"Hello, \\"world\\"\\nnext"}]', toCsv);
    expect(result.output).toBe('note\n"Hello, ""world""\nnext"');
  });

  it('serialises nested values as JSON and blanks out nulls', async () => {
    const result = await jsonToCsv('[{"tags":["a","b"],"meta":{"k":1},"gone":null}]', toCsv);
    expect(result.output).toBe('tags,meta,gone\n"[""a"",""b""]","{""k"":1}",');
  });

  it('accepts arrays of arrays and a single object', async () => {
    expect((await jsonToCsv('[[1,"x"],[2,"y"]]', toCsv)).output).toBe('1,x\n2,y');
    expect((await jsonToCsv('{"a":1,"b":true}', toCsv)).output).toBe('a,b\n1,true');
  });

  it('can omit the header and use another delimiter', async () => {
    expect((await jsonToCsv('[{"a":1,"b":2}]', { ...toCsv, header: false })).output).toBe('1,2');
    expect((await jsonToCsv('[{"a":1,"b":2}]', { ...toCsv, delimiter: 'tab' })).output).toBe(
      'a\tb\n1\t2',
    );
  });

  it('rejects invalid, scalar, empty and mixed JSON', async () => {
    await expect(jsonToCsv('{oops', toCsv)).rejects.toThrow(/not valid JSON/);
    await expect(jsonToCsv('[{"a":1},]', toCsv)).rejects.toThrow(/not valid JSON/);
    await expect(jsonToCsv('[{"a":1}] trailing', toCsv)).rejects.toThrow(/not valid JSON/);
    await expect(jsonToCsv('   ', toCsv)).rejects.toThrow('There is no JSON to convert.');
    for (const scalar of ['42', '"text"', 'true', 'null', ' -1.5e3 ']) {
      await expect(jsonToCsv(scalar, toCsv), scalar).rejects.toThrow(/cannot be laid out/);
    }
    await expect(jsonToCsv('[]', toCsv)).rejects.toThrow(/empty/);
    await expect(jsonToCsv(' [ \n ] ', toCsv)).rejects.toThrow(/empty/);
    await expect(jsonToCsv('[{"a":1},[2]]', toCsv)).rejects.toThrow(/cannot be laid out/);
    await expect(jsonToCsv('[1,2]', toCsv)).rejects.toThrow(/cannot be laid out/);
    await expect(jsonToCsv('[{"a":1},null]', toCsv)).rejects.toThrow(/cannot be laid out/);
  });

  it('copies numbers digit for digit, so ids past 2^53 are not rounded', async () => {
    expect((await jsonToCsv('[{"id":12345678901234567890}]', toCsv)).output).toBe(
      'id\n12345678901234567890',
    );
    const json =
      '[{"id":-9223372036854775808,"pi":3.14159265358979323846,"big":1e400,"small":1.50,"n":-0}]';
    expect((await jsonToCsv(json, toCsv)).output).toBe(
      'id,pi,big,small,n\n-9223372036854775808,3.14159265358979323846,1e400,1.50,-0',
    );
    expect((await jsonToCsv('[[18446744073709551615, 1],[2, 3]]', toCsv)).output).toBe(
      '18446744073709551615,1\n2,3',
    );
    expect((await jsonToCsv('{"id":12345678901234567890}', toCsv)).output).toBe(
      'id\n12345678901234567890',
    );
    expect(
      (await jsonToCsv('[{"meta":{"id":12345678901234567890,"ids":[9007199254740993]}}]', toCsv))
        .output,
    ).toBe('meta\n"{""id"":12345678901234567890,""ids"":[9007199254740993]}"');
  });

  it('keeps keys in the order written, even when they look like numbers', async () => {
    expect((await jsonToCsv('[{"region":"North","2024":"5","2023":"4"}]', toCsv)).output).toBe(
      'region,2024,2023\nNorth,5,4',
    );
    expect((await jsonToCsv('[{"b":1,"10":2},{"2":3,"a":4,"10":5}]', toCsv)).output).toBe(
      'b,10,2,a\n1,2,,\n,5,3,4',
    );
    expect((await jsonToCsv('[{"m":{"b":1,"2":2,"1":3}}]', toCsv)).output).toBe(
      'm\n"{""b"":1,""2"":2,""1"":3}"',
    );
  });

  it('treats keys that every object inherits like any other column', async () => {
    expect((await jsonToCsv('[{"__proto__":"x","b":1},{"b":2}]', toCsv)).output).toBe(
      '__proto__,b\nx,1\n,2',
    );
    expect(
      (await jsonToCsv('[{"constructor":"x"},{"a":1},{"toString":2,"hasOwnProperty":3}]', toCsv))
        .output,
    ).toBe('constructor,a,toString,hasOwnProperty\nx,,,\n,1,,\n,,2,3');
  });

  it('uses the last value of a repeated key, as JSON does', async () => {
    const result = await jsonToCsv('[{"a":"=1+1","b":2,"a":"ok"}]', toCsv);
    expect(result.output).toBe('a,b\nok,2');
    expect(result.summary).toBe('1 row and 2 columns written.');
  });

  it('reads strings, escapes and spacing the way JSON.parse does', async () => {
    const tricky = [
      { s: 'comma, bracket ] brace } colon : quote " backslash \\', t: 'x' },
      { s: 'line\nbreak\ttab é 😀 \u2028', t: '' },
      { s: '{"not":"an object"}', t: '[1,2]' },
      { s: 'ends with a backslash \\', t: '\\"' },
    ];
    const expected = 's,t\n' + tricky.map((row) => csvRow([row.s, row.t])).join('\n');
    expect((await jsonToCsv(JSON.stringify(tricky), toCsv)).output).toBe(expected);
    expect((await jsonToCsv(JSON.stringify(tricky, null, '\t'), toCsv)).output).toBe(expected);
    // Escapes that JSON.stringify never writes itself.
    expect((await jsonToCsv('[{"s":"\\u00e9\\/\\ud83d\\ude00\\u0041"}]', toCsv)).output).toBe(
      's\né/😀A',
    );
    expect(
      (
        await jsonToCsv(
          ' \n[ { "a" : 1 ,\r\n\t"b" : [ 1 , { "c" : " x " } ] , "d" : null , "e" : false } ]\n ',
          toCsv,
        )
      ).output,
    ).toBe('a,b,d,e\n1,"[1,{""c"":"" x ""}]",,false');
    expect((await jsonToCsv('[{"a":{},"b":[],"c":""}]', toCsv)).output).toBe('a,b,c\n{},[],');
    expect((await jsonToCsv('[[],[1,[2,[3,[]]]],[{"a":[{}]}]]', toCsv)).output).toBe(
      '\n1,"[2,[3,[]]]"\n"{""a"":[{}]}"',
    );
  });

  it('agrees with JSON.parse on generated documents', async () => {
    // Seeded, so a failure can be reproduced.
    let seed = 7;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
    const pieces = ['a', 'Z', ' ', '"', '\\', ',', ':', '{', '}', '[', ']', '\n', '\t', '\r'];
    pieces.push('é', '😀', '/', "'", '\u2028', '0');
    const text = (longest: number) =>
      Array.from({ length: Math.floor(random() * longest) }, () => pick(pieces)).join('');
    // Keys and strings start with a letter: JSON.parse then keeps the keys in the order written,
    // and nothing looks like a formula.
    const record = (depth: number, fewest: number): Record<string, unknown> =>
      Object.fromEntries(
        Array.from({ length: fewest + Math.floor(random() * 4) }, () => [
          `k${text(4)}`,
          value(depth),
        ]),
      );
    const value = (depth: number): unknown => {
      const roll = random();
      if (depth > 0 && roll < 0.15) {
        return Array.from({ length: Math.floor(random() * 3) }, () => value(depth - 1));
      }
      if (depth > 0 && roll < 0.3) return record(depth - 1, 0);
      if (roll < 0.6) return `s${text(8)}`;
      if (roll < 0.75) return Math.floor(random() * 2000) - 1000;
      if (roll < 0.85) return random() < 0.5;
      if (roll < 0.95) return null;
      return Math.round(random() * 1e6) / 1000;
    };
    const cell = (item: unknown): string =>
      item === null || item === undefined
        ? ''
        : typeof item === 'object'
          ? JSON.stringify(item)
          : String(item);

    for (let run = 0; run < 300; run += 1) {
      const rows = Array.from({ length: 1 + Math.floor(random() * 4) }, () => record(2, 1));
      const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
      const expected = [columns, ...rows.map((row) => columns.map((column) => cell(row[column])))]
        .map(csvRow)
        .join('\n');
      const json = JSON.stringify(rows, null, pick([undefined, 2, '\t']));
      expect((await jsonToCsv(json, toCsv)).output, json).toBe(expected);
    }
  });

  it('stops text that starts like a formula from running in a spreadsheet', async () => {
    const json = '[{"x":"=HYPERLINK(\\"http://e.x\\",\\"a\\")","y":"+1+cmd","z":"@SUM(A1)"}]';
    const result = await jsonToCsv(json, toCsv);
    expect(result.output).toBe('x,y,z\n"\'=HYPERLINK(""http://e.x"",""a"")",\'+1+cmd,\'@SUM(A1)');
    expect(result.summary).toBe(
      '1 row and 3 columns written. 3 cells started like a spreadsheet formula and were prefixed with an apostrophe to stay as text.',
    );

    const more = await jsonToCsv('[["-2+3", "\\t=1", "\\r=1", "+44 20 7946 0958", "safe"]]', toCsv);
    expect(more.output).toBe("'-2+3,'\t=1,\"'\r=1\",'+44 20 7946 0958,safe");
    expect(more.summary).toBe(
      '1 row written. 4 cells started like a spreadsheet formula and were prefixed with an apostrophe to stay as text.',
    );
  });

  it('leaves numbers, signed numbers written as text, booleans and nested values alone', async () => {
    const json =
      '[{"n":-5,"e":-1.5e3,"text":"-5","plus":"+3,20","money":"-1,234.56","ok":true,"nested":{"f":"=1+1"}}]';
    const result = await jsonToCsv(json, toCsv);
    expect(result.output).toBe(
      'n,e,text,plus,money,ok,nested\n-5,-1.5e3,-5,"+3,20","-1,234.56",true,"{""f"":""=1+1""}"',
    );
    expect(result.summary).toBe('1 row and 7 columns written.');
  });

  it('knows which text a spreadsheet would run', () => {
    for (const text of [
      '=1+1',
      '+1+1',
      '-1+1',
      '@SUM(A1)',
      '\t=1',
      '\r=1',
      '-',
      '+',
      '-a',
      '-.5',
    ]) {
      expect(looksLikeFormula(text), JSON.stringify(text)).toBe(true);
    }
    for (const text of [
      '',
      'a=1',
      ' =1+1',
      '-5',
      '+5',
      '-1.5',
      '+3,20',
      '-1,234.56',
      '1+1',
      "'=1",
    ]) {
      expect(looksLikeFormula(text), JSON.stringify(text)).toBe(false);
    }
  });

  it('protects header names too, and only when a header is written', async () => {
    const json = '[{"=cmd":"a","@b":"=c"}]';
    const withHeader = await jsonToCsv(json, toCsv);
    expect(withHeader.output).toBe("'=cmd,'@b\na,'=c");
    expect(withHeader.summary).toMatch(/^1 row and 2 columns written\. 3 cells started like/);

    const without = await jsonToCsv(json, { ...toCsv, header: false });
    expect(without.output).toBe("a,'=c");
    expect(without.summary).toBe(
      '1 row and 2 columns written. 1 cell started like a spreadsheet formula and was prefixed with an apostrophe to stay as text.',
    );
  });

  it('writes formulas as they are when protection is turned off', async () => {
    const json = '[{"x":"=HYPERLINK(\\"http://e.x\\",\\"a\\")","y":"+1+cmd","=z":"@SUM(A1)"}]';
    const result = await jsonToCsv(json, { ...toCsv, escapeFormulas: false });
    expect(result.output).toBe('x,y,=z\n"=HYPERLINK(""http://e.x"",""a"")",+1+cmd,@SUM(A1)');
    expect(result.summary).toBe('1 row and 3 columns written.');
  });
});

/** One CSV line written by hand, independently of the code under test. */
function csvRow(cells: string[]): string {
  return cells
    .map((cell) => (/[",\n\r]|^ | $/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell))
    .join(',');
}

describe('round trip', () => {
  it('survives CSV to JSON and back', async () => {
    const csv = 'name,quote\nAda,"Hello, ""world"""\nLinus,plain';
    const json = (await csvToJson(csv, toJson)).output;
    expect((await jsonToCsv(json, toCsv)).output).toBe(csv);
  });

  it('keeps column order, awkward names, empty rows and long ids both ways', async () => {
    const csv =
      'region,2024,2023,__proto__,id\nNorth,5,-4,x,12345678901234567890\n,,,,\nSouth,-1.5,+2,y,007';
    for (const detectTypes of [false, true]) {
      const json = (await csvToJson(csv, { ...toJson, detectTypes })).output;
      const back = (await jsonToCsv(json, toCsv)).output;
      // With detection on, 007 is read as the number 7; everything else is unchanged.
      expect(back).toBe(detectTypes ? csv.replace(',007', ',7') : csv);
    }
  });

  it('marks formula-like text on the way back and nothing else', async () => {
    const csv = 'balance,note\n-5,=SUM(A1)\n-1.50,ok';
    const json = (await csvToJson(csv, toJson)).output;
    expect((await jsonToCsv(json, toCsv)).output).toBe("balance,note\n-5,'=SUM(A1)\n-1.50,ok");
    expect((await jsonToCsv(json, { ...toCsv, escapeFormulas: false })).output).toBe(csv);
  });
});
