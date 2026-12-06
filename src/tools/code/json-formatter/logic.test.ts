import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import { describeJsonError, findJsonError, formatJson, locate, sortKeysDeep } from './logic';

const pretty = { indent: '2', sortKeys: false } as const;
const min = { indent: 'min', sortKeys: false } as const;
const sorted = { indent: 'min', sortKeys: true } as const;

const TOO_DEEP = 'This document is nested too deeply to format.';
const STACK_OVERFLOW = 'Maximum call stack size exceeded';

function detailOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error.detail ?? '';
    throw error;
  }
  throw new Error('Expected a ToolError');
}

/** The result, or the message of the ToolError thrown instead. Any other error is a failure. */
function outcomeOf(run: () => string): string {
  try {
    return run();
  } catch (error) {
    if (error instanceof ToolError) return error.message;
    throw error;
  }
}

const nested = (depth: number) => '['.repeat(depth) + ']'.repeat(depth);

/** Makes the engine behave like one that cannot carry numbers through as raw JSON. */
function withoutRawJson<T>(run: () => T): T {
  const target = JSON as unknown as { rawJSON?: unknown };
  const original = target.rawJSON;
  target.rawJSON = undefined;
  try {
    return run();
  } finally {
    target.rawJSON = original;
  }
}

/** Makes JSON.parse run out of stack whenever it is given a reviver, as deep nesting does. */
function withFailingReviver<T>(run: () => T): T {
  const parse = JSON.parse.bind(JSON);
  vi.spyOn(JSON, 'parse').mockImplementation((text: string, reviver?: unknown) => {
    if (reviver) throw new RangeError(STACK_OVERFLOW);
    return parse(text) as unknown;
  });
  try {
    return run();
  } finally {
    vi.restoreAllMocks();
  }
}

/** Runs with one JSON method failing, and hands back what was thrown or returned. */
function withFailing(method: 'parse' | 'stringify', error: Error, run: () => unknown): unknown {
  vi.spyOn(JSON, method).mockImplementation(() => {
    throw error;
  });
  try {
    return run();
  } catch (thrown) {
    return thrown;
  } finally {
    vi.restoreAllMocks();
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('formatJson', () => {
  it('pretty-prints with two spaces', () => {
    expect(formatJson('{"a":1,"b":[true,null]}', pretty).output).toBe(
      '{\n  "a": 1,\n  "b": [\n    true,\n    null\n  ]\n}',
    );
  });

  it('supports four spaces and tabs', () => {
    expect(formatJson('{"a":1}', { indent: '4', sortKeys: false }).output).toBe('{\n    "a": 1\n}');
    expect(formatJson('{"a":1}', { indent: 'tab', sortKeys: false }).output).toBe('{\n\t"a": 1\n}');
  });

  it('minifies', () => {
    expect(
      formatJson('{\n  "a": 1,\n  "b": [ 1, 2 ]\n}', { indent: 'min', sortKeys: false }).output,
    ).toBe('{"a":1,"b":[1,2]}');
  });

  it('sorts keys at every depth but leaves arrays in order', () => {
    const output = formatJson('{"b":{"z":1,"a":2},"a":[3,1,2]}', {
      indent: 'min',
      sortKeys: true,
    }).output;
    expect(output).toBe('{"a":[3,1,2],"b":{"a":2,"z":1}}');
  });

  it('keeps large integers and decimal formatting exactly as written', () => {
    const input = '{"id":12345678901234567890,"price":1.10,"tiny":1e-7,"neg":-0.0}';
    expect(formatJson(input, { indent: 'min', sortKeys: false }).output).toBe(input);
  });

  it('accepts every top-level JSON type', () => {
    expect(formatJson('"text"', pretty).output).toBe('"text"');
    expect(formatJson('42', pretty).output).toBe('42');
    expect(formatJson('null', pretty).output).toBe('null');
    expect(formatJson(' [ ] ', pretty).output).toBe('[]');
  });

  it('preserves unicode and escapes', () => {
    expect(formatJson('{"k":"caf\\u00e9 \\n 😀"}', { indent: 'min', sortKeys: false }).output).toBe(
      '{"k":"café \\n 😀"}',
    );
  });

  it('summarises what was parsed', () => {
    expect(formatJson('{"a":1,"b":2}', pretty).summary).toBe('Valid JSON: an object with 2 keys.');
    expect(formatJson('[1]', pretty).summary).toBe('Valid JSON: an array of 1 item.');
    expect(formatJson('7', pretty).summary).toBe('Valid JSON: a number.');
  });

  it('reports the line and column of a syntax error', () => {
    const detail = detailOf(() => formatJson('{\n  "a": 1,\n  "b": oops\n}', pretty));
    expect(detail).toMatch(/^Line 3, column 8: /);
  });

  it('rejects trailing commas, comments and empty input', () => {
    expect(() => formatJson('{"a":1,}', pretty)).toThrow(ToolError);
    expect(() => formatJson('// note\n{}', pretty)).toThrow(ToolError);
    expect(() => formatJson('   ', pretty)).toThrow(ToolError);
  });

  it('reports truncated documents', () => {
    expect(detailOf(() => formatJson('{"a": [1, 2', pretty))).toMatch(/^Line 1, column \d+: /);
  });

  it('has no warnings for an ordinary document', () => {
    expect(formatJson('{"a":1,"b":{"a":1.10},"c":[{"a":1},{"a":2}]}', pretty).warnings).toEqual([]);
  });
});

describe('sorting keys', () => {
  it('keeps a "__proto__" key instead of treating it as the prototype', () => {
    const input = '{"b":2,"__proto__":{"z":1,"a":2}}';
    expect(formatJson(input, min).output).toBe(input);
    const result = formatJson(input, sorted);
    expect(result.output).toBe('{"__proto__":{"a":2,"z":1},"b":2}');
    expect(result.summary).toBe('Valid JSON: an object with 2 keys.');
  });

  it('keeps "__proto__" keys at every depth and leaves real prototypes alone', () => {
    const copy = sortKeysDeep(JSON.parse('{"list":[{"b":1,"__proto__":null}]}')) as {
      list: object[];
    };
    expect(JSON.stringify(copy)).toBe('{"list":[{"__proto__":null,"b":1}]}');
    expect(Object.getPrototypeOf(copy.list[0])).toBe(Object.prototype);
  });

  it('sorts an object that has a "rawJSON" key like any other', () => {
    const result = formatJson('{"rawJSON":1,"b":2,"a":3}', sorted);
    expect(result.output).toBe('{"a":3,"b":2,"rawJSON":1}');
    expect(result.summary).toBe('Valid JSON: an object with 3 keys.');
    expect(formatJson('{"z":{"rawJSON":"x","b":2,"a":3}}', sorted).output).toBe(
      '{"z":{"a":3,"b":2,"rawJSON":"x"}}',
    );
  });

  it('sorts an object that has a "rawJSON" key in engines without raw JSON support', () => {
    const result = withoutRawJson(() => formatJson('{"rawJSON":1,"b":2,"a":3}', sorted));
    expect(result.output).toBe('{"a":3,"b":2,"rawJSON":1}');
    expect(result.summary).toBe('Valid JSON: an object with 3 keys.');
  });

  it('still treats numbers as numbers, not as objects', () => {
    expect(formatJson('[3,{"b":1.50,"a":12345678901234567890}]', sorted).output).toBe(
      '[3,{"a":12345678901234567890,"b":1.50}]',
    );
  });
});

describe('duplicate keys', () => {
  it('warns that the earlier value was dropped, with the place of the repeat', () => {
    const result = formatJson('{"a":1,"a":2}', min);
    expect(result.output).toBe('{"a":2}');
    expect(result.summary).toBe('Valid JSON: an object with 1 key.');
    expect(result.warnings).toEqual([
      'Duplicate key "a" at line 1, column 8: its earlier value was dropped.',
    ]);
  });

  it('gives the line and column of the first repeat and counts the rest', () => {
    const input = '{\n  "id": 1,\n  "tags": {"x": 1, "y": 2, "x": 3},\n  "id": 2,\n  "id": 3\n}';
    expect(formatJson(input, min).warnings).toEqual([
      'Duplicate key "x" at line 3, column 28, and 2 more duplicate keys after it: only the last value of each was kept.',
    ]);
    expect(formatJson('{"a":1,"a":2,"b":{"c":1,"c":2}}', min).warnings).toEqual([
      'Duplicate key "a" at line 1, column 8, and 1 more duplicate key after it: only the last value of each was kept.',
    ]);
  });

  it('compares keys after resolving escapes', () => {
    expect(formatJson('{"a":1,"\\u0061":2}', min).warnings).toEqual([
      'Duplicate key "\\u0061" at line 1, column 8: its earlier value was dropped.',
    ]);
    expect(formatJson('{"a\\n":1,"a\\\\n":2}', min).warnings).toEqual([]);
  });

  it('only compares keys within the same object', () => {
    expect(formatJson('{"a":{"a":{"a":1}},"b":[{"a":1},{"a":2}]}', min).warnings).toEqual([]);
    expect(formatJson('{"a":1,"A":2,"__proto__":3,"constructor":4}', min).warnings).toEqual([]);
  });

  it('notices a repeated "__proto__" key', () => {
    const result = formatJson('{"__proto__":1,"__proto__":2}', sorted);
    expect(result.output).toBe('{"__proto__":2}');
    expect(result.warnings).toHaveLength(1);
  });

  it('shortens a very long key in the warning without splitting a character', () => {
    const key = `"${'k'.repeat(38)}😀${'k'.repeat(500)}"`;
    expect(formatJson(`{${key}:1,${key}:2}`, min).warnings).toEqual([
      `Duplicate key "${'k'.repeat(38)}😀… at line 1, column 547: its earlier value was dropped.`,
    ]);
  });
});

describe('deep nesting', () => {
  it('formats nesting too deep for the engine to revive, which a plain parse still reads', () => {
    expect(formatJson(nested(3000), min).output).toBe(nested(3000));
    const objects = '{"a":'.repeat(3000) + '1.5' + '}'.repeat(3000);
    expect(formatJson(objects, min)).toMatchObject({ output: objects, warnings: [] });
  });

  it('never calls deeply nested valid JSON invalid, and never fails with a raw engine error', () => {
    for (const depth of [4000, 10_000, 200_000]) {
      for (const options of [min, sorted]) {
        // An engine with stack to spare may format it. If not, the reason has to be the true one.
        expect([nested(depth), TOO_DEEP]).toContain(
          outcomeOf(() => formatJson(nested(depth), options).output),
        );
      }
    }
  });

  it('explains when the engine runs out of stack writing the result', () => {
    for (const options of [min, sorted]) {
      const error = withFailing('stringify', new RangeError(STACK_OVERFLOW), () =>
        formatJson('[[1]]', options),
      );
      expect(error).toBeInstanceOf(ToolError);
      expect((error as ToolError).message).toBe(TOO_DEEP);
      expect((error as ToolError).detail).toBe(
        'It is valid JSON, but it has more levels of nesting than this browser can process.',
      );
    }
  });

  it('recognises the stack error of other engines, and passes on errors of other kinds', () => {
    const recursion = new Error('too much recursion');
    recursion.name = 'InternalError';
    const error = withFailing('stringify', recursion, () => formatJson('[1]', min));
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).message).toBe(TOO_DEEP);

    const tooLong = new RangeError('Invalid string length');
    expect(withFailing('stringify', tooLong, () => formatJson('[1]', min))).toBe(tooLong);
  });

  it('explains when even a plain parse runs out of stack on a valid document', () => {
    const overflow = new RangeError(STACK_OVERFLOW);
    const valid = withFailing('parse', overflow, () => formatJson('[[1]]', min));
    expect(valid).toBeInstanceOf(ToolError);
    expect((valid as ToolError).message).toBe(TOO_DEEP);

    const invalid = withFailing('parse', overflow, () => formatJson('[[1,]]', min));
    expect(invalid).toBeInstanceOf(ToolError);
    expect((invalid as ToolError).message).toBe('That is not valid JSON.');
    expect((invalid as ToolError).detail).toBe(
      'Line 1, column 5: trailing comma: remove the comma before ]',
    );
  });

  it('locates syntax errors at any depth', () => {
    expect(detailOf(() => formatJson('['.repeat(20_000), min))).toBe(
      'Line 1, column 20001: the document ends before it is complete',
    );
    expect(detailOf(() => formatJson(`${nested(20_000)} x`, min))).toBe(
      'Line 1, column 40002: unexpected "x" after the end of the document',
    );
    expect(findJsonError(nested(200_000))).toBeNull();
    expect(findJsonError('{"a":'.repeat(20_000) + 'null' + '}'.repeat(20_000))).toBeNull();
    expect(findJsonError('{"a":'.repeat(20_000) + '}'.repeat(20_000))?.position).toBe(100_000);
  });
});

describe('numbers that cannot be carried through as written', () => {
  const input = '{"id":12345678901234567890,\n "price":1.10,"n":[7,-2.5,1e21,0.1]}';

  it('warns when deep nesting forces a plain parse that rewrites numbers', () => {
    const result = withFailingReviver(() => formatJson(input, min));
    expect(result.output).toBe('{"id":12345678901234567000,"price":1.1,"n":[7,-2.5,1e+21,0.1]}');
    expect(result.warnings).toEqual([
      '3 numbers could not be kept exactly as written and were rewritten or rounded, the first at line 1, column 7.',
    ]);
  });

  it('warns in engines without raw JSON support', () => {
    const result = withoutRawJson(() => formatJson('[1,2,\n 1.0]', min));
    expect(result.output).toBe('[1,2,1]');
    expect(result.warnings).toEqual([
      '1 number could not be kept exactly as written and was rewritten or rounded, at line 2, column 2.',
    ]);
  });

  it('stays quiet when a plain parse changes nothing', () => {
    const plain = '{"a":[0,-1,2.5,1e+21,123456789012345680000,5e-324],"b":"1.10"}';
    expect(withFailingReviver(() => formatJson(plain, min))).toMatchObject({
      output: plain,
      warnings: [],
    });
    expect(withoutRawJson(() => formatJson(plain, min)).warnings).toEqual([]);
  });

  it('lists a duplicate key and rewritten numbers together', () => {
    expect(withoutRawJson(() => formatJson('{"a":1.0,"a":2.0}', min)).warnings).toEqual([
      'Duplicate key "a" at line 1, column 10: its earlier value was dropped.',
      '2 numbers could not be kept exactly as written and were rewritten or rounded, the first at line 1, column 6.',
    ]);
  });
});

describe('helpers', () => {
  it('locates positions across lines', () => {
    expect(locate('ab\ncd', 0)).toEqual({ line: 1, column: 1 });
    expect(locate('ab\ncd', 3)).toEqual({ line: 2, column: 1 });
    expect(locate('ab\ncd', 99)).toEqual({ line: 2, column: 3 });
  });

  it('finds nothing wrong with valid documents', () => {
    for (const valid of [
      '{}',
      '[]',
      ' {"a":[1,2,{"b":null}],"c":"x\\n\\u00e9"} ',
      '-0.5e+10',
      'true',
      '""',
    ]) {
      expect(findJsonError(valid), valid).toBeNull();
    }
  });

  it('explains common mistakes', () => {
    const reason = (text: string) => findJsonError(text)?.reason ?? '';
    expect(reason("{'a':1}")).toMatch(/property name in double quotes/);
    expect(reason('{"a":\'x\'}')).toMatch(/double quotes, not single/);
    expect(reason('[1,2,]')).toMatch(/trailing comma/);
    expect(reason('{"a":1,}')).toMatch(/trailing comma/);
    expect(reason('{"a" 1}')).toMatch(/expected ":"/);
    expect(reason('[1 2]')).toMatch(/expected "," or "\]"/);
    expect(reason('{"a":01}')).toMatch(/leading zeros/);
    expect(reason('{"a":undefined}')).toMatch(/unexpected "undefined"/);
    expect(reason('"abc')).toMatch(/never closed/);
    expect(reason('"a\\x"')).toMatch(/not a valid escape/);
    expect(reason('{} {}')).toMatch(/after the end of the document/);
    expect(reason('')).toMatch(/empty/);
    expect(reason('/* c */ {}')).toMatch(/comments are not allowed/);
  });

  it('agrees with JSON.parse about what is valid', () => {
    const samples = [
      '{"a":1}',
      '[1,,2]',
      '{"a":}',
      '1.',
      '.5',
      '+1',
      '"\\u12"',
      '[]]',
      'nul',
      '{"a":"b"',
      '1e5',
      '"\t"',
    ];
    for (const sample of samples) {
      let native = true;
      try {
        JSON.parse(sample);
      } catch {
        native = false;
      }
      expect(findJsonError(sample) === null, sample).toBe(native);
    }
  });

  it('reads a number of any length, so a later mistake is the one reported', () => {
    const digits = '1'.repeat(500);
    expect(findJsonError(`[${digits}]`)).toBeNull();
    expect(findJsonError(`[-0.${digits}e-${digits}]`)).toBeNull();
    expect(describeJsonError(`[${digits}, x]`)).toBe(
      'Line 1, column 504: unexpected "x"; text values need double quotes',
    );
    expect(describeJsonError(`[${digits}.]`)).toBe(
      'Line 1, column 502: this is not a valid number',
    );
    expect(describeJsonError(`[0${digits}]`)).toBe(
      'Line 1, column 2: numbers cannot have leading zeros',
    );
  });

  it('falls back gracefully when the scanner finds nothing', () => {
    expect(describeJsonError('{}', new Error(''))).toBe('The parser could not read this document');
    expect(describeJsonError('{')).toMatch(/^Line 1, column 2: /);
  });

  it('sortKeysDeep does not mutate its input', () => {
    const input = { b: 1, a: { d: 1, c: 2 } };
    const sorted = sortKeysDeep(input);
    expect(Object.keys(input)).toEqual(['b', 'a']);
    expect(JSON.stringify(sorted)).toBe('{"a":{"c":2,"d":1},"b":1}');
  });
});
