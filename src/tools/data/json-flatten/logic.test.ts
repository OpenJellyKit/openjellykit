import { describe, expect, it } from 'vitest';
import { parseJson, stringifyJson } from '@/engines/json-tree';
import { ToolError } from '@/lib/errors';
import { convert, flatten, readPath, unflatten, writePath, type PathStyle } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { direction: 'flatten', notation: 'dot', separator: 'dot', arrays: true };
const run = (input: string, options: Partial<Options> = {}) =>
  convert(input, { ...base, ...options });
const compact = (output: string) => stringifyJson(parseJson(output).value);
const dot: PathStyle = { notation: 'dot', separator: '.', arrays: true };
const bracket: PathStyle = { notation: 'bracket' };

function errorOf(fn: () => unknown): ToolError {
  try {
    fn();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('flatten', () => {
  it('flattens objects and arrays into dot paths', () => {
    const { output, notice } = run('{"a":{"b":1,"c":[true,{"d":null}]},"e":"x"}');
    expect(compact(output)).toBe('{"a.b":1,"a.c.0":true,"a.c.1.d":null,"e":"x"}');
    expect(notice).toEqual({ tone: 'ok', text: 'Flattened into 4 paths.' });
  });

  it('uses brackets for indexes and quotes awkward keys', () => {
    const doc = '{"a":{"b.c":[1],"d e":2,"":3,"ok_1":{"x":4}},"9":5}';
    expect(compact(run(doc, { notation: 'bracket' }).output)).toBe(
      '{"a[\\"b.c\\"][0]":1,"a[\\"d e\\"]":2,"a[\\"\\"]":3,"a.ok_1.x":4,"[\\"9\\"]":5}',
    );
  });

  it('flattens a root array and keeps empty containers as values', () => {
    expect(compact(run('[{"a":[]},{}]').output)).toBe('{"0.a":[],"1":{}}');
    expect(compact(run('[{"a":[]},{}]', { notation: 'bracket' }).output)).toBe(
      '{"[0].a":[],"[1]":{}}',
    );
    expect(compact(run('{}').output)).toBe('{}');
  });

  it('honours the separator', () => {
    const doc = '{"a":{"b":[1]}}';
    expect(compact(run(doc, { separator: 'slash' }).output)).toBe('{"a/b/0":1}');
    expect(compact(run(doc, { separator: 'underscore' }).output)).toBe('{"a_b_0":1}');
    expect(compact(run(doc, { separator: 'double' }).output)).toBe('{"a__b__0":1}');
  });

  it('warns when separator paths are ambiguous or collide', () => {
    const { output, notice } = run('{"a.b":1,"a":{"b":2},"2024":{"x":1}}');
    expect(compact(output)).toBe('{"a.b":2,"2024.x":1}');
    expect(notice.tone).toBe('warn');
    expect(notice.text).toBe([s.flattened(2), s.ambiguous(2), s.collisions(1)].join(' '));
  });

  it('words the warnings for a single key and a single path', () => {
    expect(s.ambiguous(1)).toMatch(/^1 key contains the separator or is a whole number,/);
    expect(s.ambiguous(2)).toMatch(/^2 keys contain the separator or are whole numbers,/);
    expect(s.holes(1)).toBe('1 array item had no path of its own and was filled with null.');
  });

  it('keeps numbers, Unicode and __proto__', () => {
    expect(compact(run('{"__proto__":{"ü😀":12345678901234567890}}').output)).toBe(
      '{"__proto__.ü😀":12345678901234567890}',
    );
  });

  it('refuses a single value', () => {
    const error = errorOf(() => run('42'));
    expect(error.message).toBe('Only an object or an array can be flattened.');
    expect(error.detail).toBe('This JSON is a single value, so it has no paths.');
  });
});

describe('unflatten', () => {
  const back = (input: string, options: Partial<Options> = {}) =>
    run(input, { direction: 'unflatten', ...options });

  it('rebuilds objects and arrays from dot paths', () => {
    const { output, notice } = back('{"a.b":1,"a.c.0":true,"a.c.1.d":null,"e":"x"}');
    expect(compact(output)).toBe('{"a":{"b":1,"c":[true,{"d":null}]},"e":"x"}');
    expect(notice).toEqual({ tone: 'ok', text: 'Rebuilt from 4 paths.' });
  });

  it('keeps number segments as keys when arrays are off', () => {
    expect(compact(back('{"tags.0":"a","tags.1":"b"}', { arrays: false }).output)).toBe(
      '{"tags":{"0":"a","1":"b"}}',
    );
    expect(compact(back('{"v.01":1}').output)).toBe('{"v":{"01":1}}');
  });

  it('builds a root array and fills gaps with null', () => {
    const { output, notice } = back('{"2":"c","0":"a"}');
    expect(compact(output)).toBe('["a",null,"c"]');
    expect(notice).toEqual({ tone: 'warn', text: `${s.unflattened(2)} ${s.holes(1)}` });
  });

  it('reads bracket paths, including quoted keys', () => {
    const doc =
      '{"a[\\"b.c\\"][0]":1,"a[\\"d e\\"]":2,"a.ok_1.x":4,"[\\"9\\"]":5,"q[\\"x\\\\\\"]y\\"]":6}';
    expect(compact(back(doc, { notation: 'bracket' }).output)).toBe(
      '{"a":{"b.c":[1],"d e":2,"ok_1":{"x":4}},"9":5,"q":{"x\\"]y":6}}',
    );
  });

  it('reports clashing paths', () => {
    for (const doc of [
      '{"a":1,"a.b":2}',
      '{"a.b":2,"a":1}',
      '{"a.0":1,"a.x":2}',
      '{"0":1,"x":2}',
    ]) {
      const error = errorOf(() => back(doc));
      expect(error.message).toMatch(/^The path ".+" clashes with another path\.$/);
    }
  });

  it('refuses huge indexes and deep paths', () => {
    expect(errorOf(() => back('{"a.99999999":1}')).message).toBe(
      'The index in "a.99999999" is far larger than the number of paths.',
    );
    const deep = Array.from({ length: 1001 }, () => 'a').join('.');
    expect(errorOf(() => back(`{"${deep}":1}`)).message).toBe(s.tooDeep(deep));
  });

  it('refuses input that is not a flat object', () => {
    expect(errorOf(() => back('[1]')).detail).toBe('This JSON is an array.');
    expect(errorOf(() => back('"x"')).detail).toBe('This JSON is a single value.');
    expect(compact(back('{}').output)).toBe('{}');
  });

  it.each(['a..b', 'a[', 'a[x]', 'a[0]b', '.a', 'a.', '["unterminated'])(
    'rejects the bracket path %j',
    (path) => {
      expect(readPath(path, bracket)).toBeNull();
      expect(
        errorOf(() => back(JSON.stringify({ [path]: 1 }), { notation: 'bracket' })).message,
      ).toBe(s.badPath(path));
    },
  );
});

describe('round trips', () => {
  const docs = [
    '{"a":{"b":[1,2,{"c":"d"}],"e":{}},"f":[[]],"g":null}',
    '[{"id":1,"tags":["x","y"]},{"id":2,"tags":[]}]',
    '{"ünï":{"😀":[true,false]},"__proto__":{"x":1}}',
  ];

  it.each(docs)('flatten then unflatten rebuilds %s', (doc) => {
    for (const style of [
      dot,
      bracket,
      { notation: 'dot', separator: '/', arrays: true } as const,
    ]) {
      const flat = flatten(parseJson(doc).value, style);
      expect(stringifyJson(unflatten(flat.value, style).value)).toBe(doc);
    }
  });

  it('bracket paths round-trip keys that separator paths cannot', () => {
    const doc = '{"a.b":{"0":[1]},"[x]":2,"":{"\\"":3}}';
    const flat = flatten(parseJson(doc).value, bracket);
    expect(flat.ambiguous).toBe(0);
    expect(stringifyJson(unflatten(flat.value, bracket).value)).toBe(doc);
  });

  it('writes and reads paths symmetrically', () => {
    const segments = ['a', 0, 'b c', '', 12, 'x"]y'];
    expect(readPath(writePath(segments, bracket), bracket)).toEqual(segments);
  });

  it('handles a large document', () => {
    const value = Array.from({ length: 5000 }, (_, i) => ({ id: i, nested: { tags: [i, i + 1] } }));
    const doc = JSON.stringify(value);
    const flat = run(doc);
    expect(Object.keys(JSON.parse(flat.output) as object)).toHaveLength(15000);
    expect(compact(run(flat.output, { direction: 'unflatten' }).output)).toBe(doc);
  });
});
