import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import { ToolError } from '@/lib/errors';
import { jsonToTypeScript, MAX_DEPTH, pascalCase, singular } from './logic';
import type { Options } from './options';

const base: Options = {
  declaration: 'interface',
  rootName: 'Root',
  exportTypes: true,
  readonly: false,
};

function run(json: string, options: Partial<Options> = {}): string {
  return jsonToTypeScript(json, { ...base, ...options }).output;
}

function caught(fn: () => unknown): ToolError {
  try {
    fn();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('jsonToTypeScript', () => {
  it('types a flat object', () => {
    expect(run('{"id": 1, "name": "Ana", "vip": false, "note": null}')).toBe(
      'export interface Root {\n  id: number;\n  name: string;\n  vip: boolean;\n  note: null;\n}\n',
    );
  });

  it('names nested objects after their keys, singular for array items', () => {
    expect(
      run(
        '{"customer": {"id": 1}, "line_items": [{"sku": "a"}], "categories": [{"id": 2, "x": true}]}',
      ),
    ).toBe(
      [
        'export interface Root {\n  customer: Customer;\n  line_items: LineItem[];\n  categories: Category[];\n}',
        'export interface Customer {\n  id: number;\n}',
        'export interface LineItem {\n  sku: string;\n}',
        'export interface Category {\n  id: number;\n  x: boolean;\n}',
      ].join('\n\n') + '\n',
    );
  });

  it('merges array element shapes and marks keys missing from some elements optional', () => {
    expect(run('[{"a": 1, "b": "x"}, {"a": 2, "c": true}, {"a": null, "b": "y"}]')).toBe(
      'export type Root = RootItem[];\n\nexport interface RootItem {\n  a: number | null;\n  b?: string;\n  c?: boolean;\n}\n',
    );
  });

  it('writes unions for mixed arrays and unknown for empty ones', () => {
    expect(run('{"mixed": [1, "a", null, [true]], "empty": []}')).toBe(
      'export interface Root {\n  mixed: (boolean[] | string | number | null)[];\n  empty: unknown[];\n}\n',
    );
  });

  it('reuses one declaration for identical shapes', () => {
    expect(run('{"billing": {"city": "A"}, "shipping": {"city": "B"}}')).toBe(
      'export interface Root {\n  billing: Billing;\n  shipping: Billing;\n}\n\nexport interface Billing {\n  city: string;\n}\n',
    );
  });

  it('quotes keys that are not identifiers, including __proto__ and Unicode', () => {
    expect(run('{"__proto__": 1, "content-type": "x", "日本": {"ok": true}, "2fa": false}')).toBe(
      'export interface Root {\n  __proto__: number;\n  "content-type": string;\n  "日本": 日本;\n  "2fa": boolean;\n}\n\nexport interface 日本 {\n  ok: boolean;\n}\n',
    );
  });

  it('avoids hiding global types', () => {
    expect(run('{"date": {"y": 1}, "string": {"z": 2}}')).toBe(
      'export interface Root {\n  date: DateData;\n  string: StringData;\n}\n\nexport interface DateData {\n  y: number;\n}\n\nexport interface StringData {\n  z: number;\n}\n',
    );
  });

  it('keeps names unique when keys collide', () => {
    expect(run('{"a": {"item": {"x": 1}}, "b": {"item": {"y": 1}}}')).toContain(
      'export interface Item2 {\n  y: number;\n}',
    );
  });

  it('supports type aliases, no export, read-only properties and a custom root name', () => {
    expect(
      run('{"tags": ["a"], "e": {}}', {
        declaration: 'type',
        exportTypes: false,
        readonly: true,
        rootName: 'Order',
      }),
    ).toBe(
      'type Order = {\n  readonly tags: string[];\n  readonly e: Record<string, unknown>;\n};\n',
    );
  });

  it('types a primitive or an array at the top level', () => {
    expect(run('"hello"')).toBe('export type Root = string;\n');
    expect(run('[1, 2]', { rootName: 'Scores' })).toBe('export type Scores = number[];\n');
    expect(run('[{"id": 1}]', { rootName: 'Users' })).toBe(
      'export type Users = User[];\n\nexport interface User {\n  id: number;\n}\n',
    );
  });

  it('counts the declarations it wrote', () => {
    expect(jsonToTypeScript('{"a": {"b": 1}}', base).count).toBe(2);
  });

  it('gives nothing for blank input', () => {
    expect(jsonToTypeScript('  \n', base)).toEqual({ output: '', count: 0 });
  });

  it('rejects invalid JSON and an unusable root name', () => {
    expect(caught(() => run('{"a": }')).message).toBe('That is not valid JSON.');
    const error = caught(() => run('{}', { rootName: '9lives' }));
    expect(error.message).toBe('“9lives” cannot be used as a type name.');
    expect(caught(() => run('{}', { rootName: 'string' })).message).toMatch(/cannot be used/);
  });

  it('refuses nesting deeper than the limit', () => {
    const deep = '['.repeat(MAX_DEPTH + 5) + ']'.repeat(MAX_DEPTH + 5);
    expect(caught(() => run(deep)).message).toBe(
      'This JSON is nested too deeply to turn into types.',
    );
  });

  it(
    'handles a large array in time that grows with its length',
    () => {
      const rows = (count: number) =>
        JSON.stringify(
          Array.from({ length: count }, (_, i) =>
            i % 2 ? { id: i, name: `n${i}`, tags: ['a'] } : { id: i, score: i / 2 },
          ),
        );
      const growth = measureGrowth(rows, (json) => run(json), { start: 500, max: 50_000 });
      expect(growth.ok, growth.detail).toBe(true);
      const output = run(rows(50_000));
      expect(output).toBe(
        'export type Root = RootItem[];\n\nexport interface RootItem {\n  id: number;\n  score?: number;\n  name?: string;\n  tags?: string[];\n}\n',
      );
    },
    GROWTH_TIMEOUT,
  );

  it(
    'takes time in proportion to an array whose every element has different keys',
    () => {
      const rows = (count: number) =>
        JSON.stringify(Array.from({ length: count }, (_, i) => ({ [`k${i}`]: i })));
      const growth = measureGrowth(rows, (json) => run(json), { start: 500, max: 25_000 });
      expect(growth.ok, growth.detail).toBe(true);
      const output = run(rows(100_000));
      expect(
        output.startsWith(
          'export type Root = RootItem[];\n\nexport interface RootItem {\n  k0?: number;\n  k1?: number;\n',
        ),
      ).toBe(true);
    },
    GROWTH_TIMEOUT,
  );
});

describe('naming helpers', () => {
  it('builds PascalCase names from keys', () => {
    expect(pascalCase('shipping_address')).toBe('ShippingAddress');
    expect(pascalCase('user-id')).toBe('UserId');
    expect(pascalCase('élan vital')).toBe('ÉlanVital');
    expect(pascalCase('--')).toBe('');
  });

  it('makes common plurals singular', () => {
    expect(singular('categories')).toBe('category');
    expect(singular('addresses')).toBe('address');
    expect(singular('items')).toBe('item');
    expect(singular('data')).toBe('');
    expect(singular('class')).toBe('');
  });
});
