import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import { childPath, excerptAt, parseJsonSource, positionAt, type JsonParseResult } from '.';

function errorOf(text: string) {
  const result = parseJsonSource(text);
  if (result.ok) throw new Error(`expected an error for ${JSON.stringify(text)}`);
  return result.error;
}

function valueOf(text: string): unknown {
  const result = parseJsonSource(text);
  if (!result.ok) throw new Error(`unexpected ${result.error.code} for ${JSON.stringify(text)}`);
  return result.value;
}

function agreesWithJsonParse(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

describe('parseJsonSource: valid documents', () => {
  it('parses every kind of value exactly as JSON.parse does', () => {
    const samples = [
      '{"a":1,"b":[true,false,null],"c":{"d":"e"}}',
      '[]',
      '{}',
      '0',
      '-0',
      '-12.5e-3',
      '1E+2',
      '"plain"',
      '"esc \\" \\\\ \\/ \\b \\f \\n \\r \\t \\u00e9 \\ud83d\\ude00"',
      ' \t\r\n [ 1 , 2 ] \n',
      'true',
      'null',
      '"café 日本語 😀"',
      '{"__proto__":{"polluted":true}}',
      '[[[[[]]]]]',
    ];
    for (const text of samples) {
      expect(valueOf(text), text).toEqual(JSON.parse(text));
    }
  });

  it('keeps a __proto__ key as an own property without touching the prototype', () => {
    const value = valueOf('{"__proto__":{"x":1}}') as Record<string, unknown>;
    expect(Object.keys(value)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it('counts values, keys and depth', () => {
    const result = parseJsonSource('{"a":[1,"x",null,true],"b":{"c":{}}}');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.stats).toEqual({
      root: 'object',
      values: 8,
      objects: 3,
      arrays: 1,
      strings: 1,
      numbers: 1,
      booleans: 1,
      nulls: 1,
      keys: 3,
      maxDepth: 3,
    });
  });

  it('reports a scalar root with depth 0', () => {
    const result = parseJsonSource('42');
    expect(result.ok && result.stats).toMatchObject({ root: 'number', maxDepth: 0, values: 1 });
  });

  it('handles nesting far deeper than the call stack allows', () => {
    const depth = 200_000;
    const text = '['.repeat(depth) + ']'.repeat(depth);
    const result = parseJsonSource(text, { keepValue: false });
    expect(result.ok && result.stats.maxDepth).toBe(depth);
  });

  it('leaves out the value when asked', () => {
    const result = parseJsonSource('{"a":1}', { keepValue: false });
    expect(result.ok && result.value).toBeUndefined();
  });

  it('parses a large document', () => {
    const big = JSON.stringify(
      Array.from({ length: 50_000 }, (_, k) => ({ id: k, name: `item ${k}`, tags: ['a', 'b'] })),
    );
    const result = parseJsonSource(big);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual(JSON.parse(big));
      expect(result.stats.objects).toBe(50_000);
    }
  });
});

describe('parseJsonSource: errors and positions', () => {
  const cases: [string, string, number, number, string][] = [
    // text, code, line, column, found
    ['', 'empty', 1, 1, ''],
    ['  \n ', 'empty', 2, 2, ''],
    ['﻿{}', 'byteOrderMark', 1, 1, '﻿'],
    ['[1, 2,]', 'trailingComma', 1, 6, ','],
    ['{"a": 1,\n}', 'trailingComma', 1, 8, ','],
    ["{'a': 1}", 'singleQuote', 1, 2, "'"],
    ['{"a": “b”}', 'smartQuote', 1, 7, '“'],
    ['{a: 1}', 'unquotedKey', 1, 2, 'a'],
    ['{"a": 1 // note\n}', 'comment', 1, 9, '//'],
    ['/* x */ {}', 'comment', 1, 1, '/*'],
    ['{} // end', 'comment', 1, 4, '//'],
    ['[1 2]', 'missingComma', 1, 4, '2'],
    ['{"a": 1\n "b": 2}', 'missingComma', 2, 2, '"'],
    ['{"a" 1}', 'missingColon', 1, 6, '1'],
    ['{"a":}', 'missingValue', 1, 6, '}'],
    ['[1,,2]', 'missingValue', 1, 4, ','],
    ['[1}', 'mismatchedBracket', 1, 3, '}'],
    ['{"a":[1}', 'mismatchedBracket', 1, 8, '}'],
    ['[NaN]', 'nonJsonLiteral', 1, 2, 'NaN'],
    ['-Infinity', 'nonJsonLiteral', 1, 1, '-Infinity'],
    ['{"a": undefined}', 'nonJsonLiteral', 1, 7, 'undefined'],
    ['[True]', 'wrongCaseLiteral', 1, 2, 'True'],
    ['None', 'wrongCaseLiteral', 1, 1, 'None'],
    ['[hello]', 'unquotedString', 1, 2, 'hello'],
    ['[01]', 'badNumber', 1, 2, '01'],
    ['[1.]', 'badNumber', 1, 2, '1.'],
    ['[.5]', 'badNumber', 1, 2, '.5'],
    ['[+1]', 'badNumber', 1, 2, '+1'],
    ['0x1F', 'badNumber', 1, 1, '0x1F'],
    ['1e', 'badNumber', 1, 1, '1e'],
    ['-', 'badNumber', 1, 1, '-'],
    ['1.2.3', 'badNumber', 1, 1, '1.2.3'],
    ['"a\tb"', 'controlChar', 1, 3, '\t'],
    ['"abc\n"', 'newlineInString', 1, 5, '\n'],
    ['"a\\x"', 'badEscape', 1, 3, '\\x'],
    ["'\\''", 'singleQuote', 1, 1, "'"],
    ['"\\u12G4"', 'badUnicodeEscape', 1, 2, '\\u12G4'],
    ['{"a": "abc', 'unterminatedString', 1, 7, '"'],
    ['"ends with \\', 'unterminatedString', 1, 1, '"'],
    ['{"a": 1', 'unexpectedEnd', 1, 8, ''],
    ['[', 'unexpectedEnd', 1, 2, ''],
    ['{"a": 1}}', 'extraContent', 1, 9, '}'],
    ['{} {}', 'extraContent', 1, 4, '{'],
    ['[1:2]', 'unexpectedChar', 1, 3, ':'],
    ['@', 'unexpectedChar', 1, 1, '@'],
  ];

  it.each(cases)('%j fails with %s at %i:%i', (text, code, line, column, found) => {
    const error = errorOf(text);
    expect(error.code).toBe(code);
    expect([error.at.line, error.at.column]).toEqual([line, column]);
    expect(error.found).toBe(found);
    expect(agreesWithJsonParse(text)).toBe(false);
  });

  it('names the opening bracket that was never closed', () => {
    const error = errorOf('{\n  "list": [1, 2,\n  3\n');
    expect(error.code).toBe('unexpectedEnd');
    expect(error.opener).toEqual({ char: '[', at: { offset: 12, line: 2, column: 11 } });
    expect(error.expected).toBe('commaOrCloseArray');
  });

  it('names the bracket a wrong closer does not match', () => {
    const error = errorOf('{"a": [1, 2}');
    expect(error.opener?.char).toBe('[');
    expect(error.opener?.at.column).toBe(7);
  });

  it('gives the reason a number is invalid', () => {
    expect(errorOf('01').numberReason).toBe('leadingZero');
    expect(errorOf('+1').numberReason).toBe('plusSign');
    expect(errorOf('.5').numberReason).toBe('leadingDot');
    expect(errorOf('0xff').numberReason).toBe('hex');
    expect(errorOf('1e+').numberReason).toBe('missingDigits');
    expect(errorOf('12abc').numberReason).toBe('malformed');
  });

  it('records where a broken string started', () => {
    const error = errorOf('{\n"a": "x\\q"}');
    expect(error.code).toBe('badEscape');
    expect(error.stringStart).toMatchObject({ line: 2, column: 6 });
  });

  it('counts columns in code points and treats CRLF and CR as one line break', () => {
    expect(errorOf('["😀😀", x]').at.column).toBe(8);
    expect(errorOf('[\r\n1,\r\n]').at).toMatchObject({ line: 2, column: 2 });
    expect(errorOf('[\r1\r2]').at).toMatchObject({ line: 3, column: 1 });
  });

  it('agrees with JSON.parse on what is valid, over many mutations', () => {
    const base = '{"a": [1, -2.5e3, "x\\n\\u00e9"], "b": {"c": null, "d": true}}';
    const inserts = ['', ',', ':', '"', "'", '}', ']', '{', '[', '0', ' ', 'x', '\\', '.'];
    for (let at = 0; at <= base.length; at++) {
      for (const insert of inserts) {
        const text = base.slice(0, at) + insert + base.slice(at);
        const ours = parseJsonSource(text).ok;
        expect(ours, text).toBe(agreesWithJsonParse(text));
      }
      const deleted = base.slice(0, at) + base.slice(at + 1);
      expect(parseJsonSource(deleted).ok, deleted).toBe(agreesWithJsonParse(deleted));
    }
  });
});

describe('parseJsonSource: warnings', () => {
  function warningsOf(text: string): JsonParseResult['warnings'] {
    return parseJsonSource(text).warnings;
  }

  it('finds duplicate keys with their position and object path', () => {
    const warnings = warningsOf('{"a": 1,\n "b": {"x": 1, "x": 2},\n "a": 3}');
    expect(warnings.map((w) => [w.code, w.text, w.path, w.at.line, w.at.column])).toEqual([
      ['duplicateKey', 'x', '$.b', 2, 16],
      ['duplicateKey', 'a', '$', 3, 2],
    ]);
  });

  it('flags integers that lose precision, and only those', () => {
    const warnings = warningsOf(
      '[9007199254740991, 9007199254740993, 10000000000000000, -9007199254740995]',
    );
    expect(warnings.map((w) => [w.text, w.path])).toEqual([
      ['9007199254740993', '$[1]'],
      ['-9007199254740995', '$[3]'],
    ]);
  });

  it('flags numbers too large for a double', () => {
    const warnings = warningsOf('{"big": 1e400}');
    expect(warnings).toEqual([
      {
        code: 'numberOverflow',
        at: { offset: 8, line: 1, column: 9 },
        text: '1e400',
        path: '$.big',
      },
    ]);
  });

  it('flags escaped lone surrogates but not escaped pairs', () => {
    expect(warningsOf('["\\ud83d\\ude00"]')).toEqual([]);
    const warnings = warningsOf('{"k": ["ok", "\\ud800x"]}');
    expect(warnings.map((w) => [w.code, w.path])).toEqual([['loneSurrogate', '$.k[1]']]);
  });

  it('builds paths for awkward keys', () => {
    const warnings = warningsOf('{"a b": {"1x": [{"k": 1, "k": 2}]}}');
    expect(warnings[0]?.path).toBe('$["a b"]["1x"][0]');
  });

  it('caps the list but keeps exact counts', () => {
    const text = `{${Array.from({ length: 50 }, () => '"k": 1').join(',')}}`;
    const result = parseJsonSource(text, { maxWarnings: 10 });
    expect(result.warnings).toHaveLength(10);
    expect(result.warningCounts.duplicateKey).toBe(49);
  });

  it('keeps warnings found before a syntax error', () => {
    const result = parseJsonSource('{"a": 1, "a": 2,}');
    expect(result.ok).toBe(false);
    expect(result.warningCounts.duplicateKey).toBe(1);
  });
});

describe('helpers', () => {
  it('positionAt maps offsets to lines and columns', () => {
    expect(positionAt('ab\ncd', 4)).toEqual({ offset: 4, line: 2, column: 2 });
    expect(positionAt('é😀x', 3)).toEqual({ offset: 3, line: 1, column: 3 });
    expect(positionAt('', 0)).toEqual({ offset: 0, line: 1, column: 1 });
  });

  it('excerptAt splits the line around the offset and clips long lines', () => {
    expect(excerptAt('first\n[1 2]\nlast', 9)).toEqual({
      before: '[1 ',
      at: '2',
      after: ']',
      clippedStart: false,
      clippedEnd: false,
    });
    const long = 'x'.repeat(500);
    const clipped = excerptAt(long, 250, 10);
    expect(clipped.before).toHaveLength(10);
    expect(clipped.after).toHaveLength(10);
    expect(clipped.clippedStart && clipped.clippedEnd).toBe(true);
    expect(excerptAt('[1', 2).at).toBe('');
  });

  it('childPath quotes keys that are not identifiers', () => {
    expect(childPath('$', 'name')).toBe('$.name');
    expect(childPath('$', 3)).toBe('$[3]');
    expect(childPath('$', 'with space')).toBe('$["with space"]');
    expect(childPath('$', 'é')).toBe('$["é"]');
  });
});

describe('whitespace that JSON does not allow', () => {
  it('reports a pasted non-breaking or zero-width space as the character it is', () => {
    for (const [text, offset, found] of [
      [' ', 0, ' '],
      ['{"a": 1}', 5, ' '],
      ['[1 ,2]', 2, ' '],
      ['[1,​2]', 3, '​'],
      ['{　"a":1}', 1, '　'],
    ] as const) {
      expect(errorOf(text)).toMatchObject({ code: 'unexpectedChar', found, at: { offset } });
    }
  });

  it('still treats letters beyond ASCII as part of a bare word', () => {
    expect(errorOf('[café]')).toMatchObject({ code: 'unquotedString', found: 'café' });
  });
});

describe('positions on one very long line', () => {
  it(
    'does not rescan the line for each warning late in a minified document',
    () => {
      const tail = Array.from({ length: 300 }, () => '{"a":1,"a":2}').join(',');
      const text = `[${'1,'.repeat(4_500_000)}${tail}]`;
      const result = parseJsonSource(text, { keepValue: false, maxWarnings: 200 });
      expect(result.warnings).toHaveLength(200);
      const first = result.warnings[0];
      expect(first?.at).toEqual(positionAt(text, first?.at.offset ?? 0));
      const last = result.warnings.at(-1);
      expect(last?.at).toEqual(positionAt(text, last?.at.offset ?? 0));

      // Rescanning made the time the line's length times the number of warnings: grow both four
      // times and that is sixteen times the work; resuming from the last position, four.
      const growth = measureGrowth(
        (size) =>
          `[${'1,'.repeat(size)}${Array.from({ length: size / 100 }, () => '{"a":1,"a":2}').join(',')}]`,
        (document) => parseJsonSource(document, { keepValue: false, maxWarnings: Infinity }),
        { start: 10_000, max: 400_000 },
      );
      expect(growth.ok, growth.detail).toBe(true);
    },
    GROWTH_TIMEOUT,
  );

  it('counts columns in code points when resuming along a line', () => {
    const text = '{"😀":1,"😀":2,"é":3,"é":4}';
    const result = parseJsonSource(text);
    expect(result.warnings.map((w) => w.at.column)).toEqual([8, 20]);
    for (const w of result.warnings) expect(w.at).toEqual(positionAt(text, w.at.offset));
  });
});
