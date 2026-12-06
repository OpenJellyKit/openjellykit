import { describe, expect, it } from 'vitest';
import { DRAFT, FORMATS, MAX_DEPTH, generateSchema } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { samples: false, required: true, noExtra: false, formats: true };

function schema(input: unknown, options: Partial<Options> = {}): Record<string, unknown> {
  const text = typeof input === 'string' ? input : JSON.stringify(input);
  return JSON.parse(generateSchema(text, { ...base, ...options }).output) as Record<
    string,
    unknown
  >;
}

describe('generateSchema', () => {
  it('describes scalars with the 2020-12 dialect', () => {
    expect(schema(1)).toEqual({ $schema: DRAFT, type: 'integer' });
    expect(schema(1.5)).toEqual({ $schema: DRAFT, type: 'number' });
    expect(schema('"x"')).toEqual({ $schema: DRAFT, type: 'string' });
    expect(schema(true)).toEqual({ $schema: DRAFT, type: 'boolean' });
    expect(schema(null)).toEqual({ $schema: DRAFT, type: 'null' });
    expect(DRAFT).toBe('https://json-schema.org/draft/2020-12/schema');
  });

  it('describes objects with properties in their order and required keys', () => {
    expect(schema({ b: 1, a: 'x', c: null })).toEqual({
      $schema: DRAFT,
      type: 'object',
      properties: { b: { type: 'integer' }, a: { type: 'string' }, c: { type: 'null' } },
      required: ['b', 'a', 'c'],
    });
    expect(Object.keys(schema({ b: 1, a: 2 }).properties as object)).toEqual(['b', 'a']);
  });

  it('merges array items: union of keys, intersection for required, widened types', () => {
    expect(
      schema([
        { id: 1, name: 'a' },
        { id: 2.5, extra: true },
        { id: 3, name: null },
      ]),
    ).toEqual({
      $schema: DRAFT,
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'number' },
          name: { type: ['string', 'null'] },
          extra: { type: 'boolean' },
        },
        required: ['id'],
      },
    });
  });

  it('describes mixed arrays and empty arrays', () => {
    expect(schema([1, 'a', [2], { k: 1 }]).items).toEqual({
      type: ['object', 'array', 'string', 'integer'],
      properties: { k: { type: 'integer' } },
      required: ['k'],
      items: { type: 'integer' },
    });
    expect(schema([])).toEqual({ $schema: DRAFT, type: 'array' });
    expect(schema({ list: [[], [1]] }).properties).toEqual({
      list: { type: 'array', items: { type: 'array', items: { type: 'integer' } } },
    });
  });

  it('treats a top-level array as examples when asked', () => {
    const result = generateSchema(JSON.stringify([{ a: 1 }, { a: 2, b: 'x' }]), {
      ...base,
      samples: true,
    });
    expect(JSON.parse(result.output)).toEqual({
      $schema: DRAFT,
      type: 'object',
      properties: { a: { type: 'integer' }, b: { type: 'string' } },
      required: ['a'],
    });
    expect(result.summary).toBe(
      'Merged from 2 examples. 2 properties described, from 2 objects in the sample.',
    );
  });

  it('leaves out required, or adds additionalProperties, as asked', () => {
    expect(schema({ a: { b: 1 } }, { required: false })).toEqual({
      $schema: DRAFT,
      type: 'object',
      properties: { a: { type: 'object', properties: { b: { type: 'integer' } } } },
    });
    expect(schema({ a: {} }, { noExtra: true })).toEqual({
      $schema: DRAFT,
      type: 'object',
      properties: { a: { type: 'object', properties: {}, additionalProperties: false } },
      required: ['a'],
      additionalProperties: false,
    });
  });

  it('detects string formats only when every value agrees', () => {
    const values: [string, string][] = [
      ['2024-02-29T23:59:60.5+05:30', 'date-time'],
      ['2024-02-29', 'date'],
      ['08:30:00Z', 'time'],
      ['6F1C2A4E-3B7D-4C8E-9F10-2A3B4C5D6E7F', 'uuid'],
      ['192.168.0.255', 'ipv4'],
      ['ana@example.co.uk', 'email'],
      ['https://example.com/a?b=c', 'uri'],
    ];
    for (const [value, format] of values) {
      expect(schema({ v: value }).properties).toEqual({ v: { type: 'string', format } });
    }
    expect(schema([{ d: '2024-01-01' }, { d: 'soon' }]).items).toMatchObject({
      properties: { d: { type: 'string' } },
    });
    expect(schema(['2024-01-01', '2024-01-01T00:00:00Z']).items).toEqual({ type: 'string' });
    expect(schema({ v: '2024-01-01' }, { formats: false }).properties).toEqual({
      v: { type: 'string' },
    });
    expect(schema(['a@b.c', null]).items).toEqual({ type: ['string', 'null'], format: 'email' });
  });

  it('rejects look-alikes for formats', () => {
    const name = (value: string) => FORMATS.find((format) => format.test(value))?.name ?? null;
    expect(name('2023-02-29')).toBeNull();
    expect(name('2024-13-01')).toBeNull();
    expect(name('2024-01-01 10:00:00Z')).toBeNull();
    expect(name('24:00:00Z')).toBeNull();
    expect(name('10:00:00')).toBeNull();
    expect(name('256.1.1.1')).toBeNull();
    expect(name('01.1.1.1')).toBeNull();
    expect(name('a@b')).toBeNull();
    expect(name('example.com')).toBeNull();
  });

  it('keeps Unicode and hostile keys as ordinary properties', () => {
    const output = generateSchema(
      '{"__proto__": {"x": 1}, "constructor": "c", "名前": "🎉"}',
      base,
    ).output;
    expect(output).toContain('"__proto__": {');
    const parsed = JSON.parse(output) as {
      properties: Record<string, unknown>;
      required: string[];
    };
    expect(Object.keys(parsed.properties)).toEqual(['__proto__', 'constructor', '名前']);
    expect(parsed.required).toEqual(['__proto__', 'constructor', '名前']);
  });

  it('summarises what it described', () => {
    expect(generateSchema(s.sample, base).summary).toBe(
      '11 properties described, from 4 objects in the sample.',
    );
    const sample = schema(s.sample);
    expect(sample).toMatchObject({
      type: 'array',
      items: {
        properties: {
          id: { type: 'string', format: 'uuid' },
          age: { type: 'number' },
          joined: { type: 'string', format: 'date-time' },
          tags: { type: 'array', items: { type: 'string' } },
          address: {
            type: 'object',
            properties: { postcode: { type: ['string', 'null'] } },
            required: ['city', 'postcode'],
          },
        },
        required: ['id', 'name', 'email', 'age', 'verified', 'joined', 'tags', 'address'],
      },
    });
  });

  it('handles a large array quickly', () => {
    const rows = Array.from({ length: 50_000 }, (_, index) => ({
      id: index,
      label: `row ${index}`,
      odd: index % 2 === 1 ? true : undefined,
    }));
    const result = schema(rows);
    expect(result.items).toEqual({
      type: 'object',
      properties: { id: { type: 'integer' }, label: { type: 'string' }, odd: { type: 'boolean' } },
      required: ['id', 'label'],
    });
  });

  it('reports invalid input', () => {
    expect(() => generateSchema('{"a": }', base)).toThrow(s.invalidJson);
    expect(() => generateSchema('{"a": 1}', { ...base, samples: true })).toThrow(s.notAnArray);
    expect(() => generateSchema('[]', { ...base, samples: true })).toThrow(s.emptyArray);
    const deep = `${'['.repeat(MAX_DEPTH + 2)}${']'.repeat(MAX_DEPTH + 2)}`;
    expect(() => generateSchema(deep, base)).toThrow(s.tooDeep(MAX_DEPTH));
  });
});
