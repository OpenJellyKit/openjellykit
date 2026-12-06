import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  canonicalKey,
  canonicalNumber,
  formatPath,
  isJsonObject,
  jsonEqual,
  JsonNumber,
  jsonType,
  locate,
  MAX_DEPTH,
  parseJson,
  stringifyJson,
} from './index';

function errorOf(text: string): ToolError {
  try {
    parseJson(text);
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

const roundTrip = (text: string, indent = '') => stringifyJson(parseJson(text).value, indent);

describe('parseJson', () => {
  it('writes back exactly what JSON.stringify writes for ordinary documents', () => {
    const docs = [
      '{"a":1,"b":[true,false,null],"c":{"d":"e"}}',
      '[]',
      '{}',
      '"just a string"',
      '-0.0005',
      '[1,[2,[3,[4]]],{"x":[{}]}]',
    ];
    for (const doc of docs) {
      expect(roundTrip(doc)).toBe(JSON.stringify(JSON.parse(doc)));
      expect(roundTrip(doc, '  ')).toBe(JSON.stringify(JSON.parse(doc), null, 2));
    }
  });

  it('keeps numbers exactly as written', () => {
    expect(roundTrip('[12345678901234567890, 1.10, 1E+2, -0]')).toBe(
      '[12345678901234567890,1.10,1E+2,-0]',
    );
    const value = parseJson('3.5').value;
    expect(value).toBeInstanceOf(JsonNumber);
    expect((value as JsonNumber).value).toBe(3.5);
  });

  it('decodes escapes and keeps Unicode, emoji and lone surrogates', () => {
    expect(parseJson('"caf\\u00e9 \\ud83d\\ude00 \\n \\" \\/"').value).toBe('café 😀 \n " /');
    expect(parseJson('"日本語 🎉"').value).toBe('日本語 🎉');
    expect(roundTrip('"\\ud800"')).toBe('"\\ud800"');
  });

  it('treats __proto__ as an ordinary key', () => {
    const { value } = parseJson('{"__proto__":{"polluted":true},"a":1}');
    expect(isJsonObject(value) && [...value.keys()]).toEqual(['__proto__', 'a']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(roundTrip('{"__proto__":1}')).toBe('{"__proto__":1}');
  });

  it('keeps the last of repeated keys, in the first position, and reports where', () => {
    const parsed = parseJson('{\n  "a": 1,\n  "b": 2,\n  "a": 3\n}');
    expect(stringifyJson(parsed.value)).toBe('{"a":3,"b":2}');
    expect(parsed.duplicateKeys).toBe(1);
    expect(parsed.firstDuplicate).toEqual({ key: 'a', line: 4, column: 3 });
  });

  it('ignores a byte order mark and surrounding whitespace', () => {
    expect(roundTrip('﻿ \n\t{"a":1}\r\n')).toBe('{"a":1}');
  });

  it('handles a large document', () => {
    const big = JSON.stringify(
      Array.from({ length: 20000 }, (_, i) => ({ id: i, name: `item ${i}`, ok: i % 2 === 0 })),
    );
    expect(roundTrip(big)).toBe(big);
  });

  it('refuses nesting deeper than the limit but accepts the limit itself', () => {
    expect(() => parseJson('['.repeat(MAX_DEPTH) + ']'.repeat(MAX_DEPTH))).not.toThrow();
    expect(errorOf('['.repeat(MAX_DEPTH + 1) + ']'.repeat(MAX_DEPTH + 1)).message).toBe(
      'This JSON is nested more than 1,000 levels deep.',
    );
    expect(errorOf('['.repeat(100000)).message).toMatch(/nested more than/);
  });

  it.each([
    ['', 'There is no JSON here yet.', undefined],
    ['   \n ', 'There is no JSON here yet.', undefined],
    [
      '{"a":1,}',
      'That is not valid JSON.',
      'Line 1, column 8: expected a property name in double quotes, found "}"',
    ],
    [
      '[1,2',
      'That is not valid JSON.',
      'Line 1, column 5: expected "," or "]", found the end of the input',
    ],
    [
      '{"a" 1}',
      'That is not valid JSON.',
      'Line 1, column 6: expected ":" after the property name, found "1"',
    ],
    [
      '{"a":1 "b":2}',
      'That is not valid JSON.',
      'Line 1, column 8: expected "," or "}", found """',
    ],
    [
      "{'a':1}",
      'That is not valid JSON.',
      'Line 1, column 2: expected a property name in double quotes, found a single quote (JSON strings use double quotes)',
    ],
    [
      '[undefined]',
      'That is not valid JSON.',
      'Line 1, column 2: expected a value, found "undefined"',
    ],
    ['"abc', 'That is not valid JSON.', 'Line 1, column 1: this string is never closed'],
    [
      '"a\tb"',
      'That is not valid JSON.',
      'Line 1, column 3: a string cannot contain a raw line break, tab or other control character',
    ],
    [
      '"bad \\x escape"',
      'That is not valid JSON.',
      'Line 1, column 6: this string has an invalid escape sequence',
    ],
    [
      '"\\u12"',
      'That is not valid JSON.',
      'Line 1, column 2: this string has an invalid escape sequence',
    ],
    ['01', 'That is not valid JSON.', 'Line 1, column 1: this is not a valid JSON number'],
    ['1.', 'That is not valid JSON.', 'Line 1, column 1: this is not a valid JSON number'],
    ['-', 'That is not valid JSON.', 'Line 1, column 1: this is not a valid JSON number'],
    [
      '{} {}',
      'That is not valid JSON.',
      'Line 1, column 4: unexpected "{" after the end of the document',
    ],
    [
      '[\n  "é😀", nope]',
      'That is not valid JSON.',
      'Line 2, column 9: expected a value, found "nope"',
    ],
  ])('rejects %j', (text, message, detail) => {
    const error = errorOf(text);
    expect(error.message).toBe(message);
    expect(error.detail).toBe(detail);
  });
});

describe('stringifyJson', () => {
  it('writes tabs and empty containers', () => {
    expect(roundTrip('{"a":[],"b":{},"c":[1]}', '\t')).toBe(
      '{\n\t"a": [],\n\t"b": {},\n\t"c": [\n\t\t1\n\t]\n}',
    );
  });
});

describe('canonicalNumber', () => {
  it.each([
    ['1', '1e0'],
    ['1.0', '1e0'],
    ['10e-1', '1e0'],
    ['0.1e1', '1e0'],
    ['100', '1e2'],
    ['-0', '0'],
    ['0.000', '0'],
    ['-12.5E+3', '-125e2'],
    ['12345678901234567890', '1234567890123456789e1'],
    ['1e999999999999999999', '1e999999999999999999'],
  ])('%s is %s', (raw, expected) => {
    expect(canonicalNumber(raw)).toBe(expected);
  });

  it('tells apart numbers that are the same double', () => {
    expect(canonicalNumber('12345678901234567890')).not.toBe(
      canonicalNumber('12345678901234567891'),
    );
  });
});

describe('jsonEqual and canonicalKey', () => {
  it('ignore key order and number spelling, but not array order or types', () => {
    const a = parseJson('{"x":1,"y":[1,2],"z":{"p":null}}').value;
    const b = parseJson('{"z":{"p":null},"y":[1.0,2e0],"x":10e-1}').value;
    expect(jsonEqual(a, b)).toBe(true);
    expect(canonicalKey(a)).toBe(canonicalKey(b));
    expect(jsonEqual(parseJson('[1,2]').value, parseJson('[2,1]').value)).toBe(false);
    expect(jsonEqual(parseJson('"1"').value, parseJson('1').value)).toBe(false);
    expect(jsonEqual(parseJson('{"a":1}').value, parseJson('{"a":1,"b":2}').value)).toBe(false);
    expect(jsonEqual(parseJson('{"a":1}').value, parseJson('{"b":1}').value)).toBe(false);
  });
});

describe('helpers', () => {
  it('formats paths as JSONPath', () => {
    expect(formatPath([])).toBe('$');
    expect(formatPath(['order', 'items', 0, 'unit price', 'é', '__proto__'])).toBe(
      '$.order.items[0]["unit price"]["é"].__proto__',
    );
  });

  it('locates offsets by line and character', () => {
    expect(locate('ab\ncd', 4)).toEqual({ line: 2, column: 2 });
    expect(locate('😀x', 2)).toEqual({ line: 1, column: 2 });
  });

  it('names types', () => {
    expect(
      ['null', 'true', '"s"', '1', '[]', '{}'].map((t) => jsonType(parseJson(t).value)),
    ).toEqual(['null', 'boolean', 'string', 'number', 'array', 'object']);
  });
});
