import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export const MAX_DEPTH = 256;
export const DRAFT = code`https://json-schema.org/draft/2020-12/schema`;

type TypeName = 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';
const TYPE_ORDER: TypeName[] = [
  'object',
  'array',
  'string',
  'number',
  'integer',
  'boolean',
  'null',
];

/** What every value seen at one place in the sample had in common. */
type Shape = {
  types: Set<TypeName>;
  /** undefined until a string is seen; null once strings disagree or match no format. */
  format?: string | null;
  object?: { properties: Map<string, Shape>; seen: Map<string, number>; count: number };
  /** null while only empty arrays have been seen. */
  items?: Shape | null;
};

type Format = { name: string; test: (value: string) => boolean };

function validDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
  return day <= days;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d:([0-5]\d|60)(\.\d+)?([Zz]|[+-]([01]\d|2[0-3]):[0-5]\d)$/;

function isDate(value: string): boolean {
  const match = DATE.exec(value);
  return match !== null && validDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

/** Checked in this order; the first that every string matches wins. */
export const FORMATS: Format[] = [
  {
    name: 'date-time',
    test: (value) => {
      const at = value.search(/[Tt]/);
      return at === 10 && isDate(value.slice(0, 10)) && TIME.test(value.slice(11));
    },
  },
  { name: 'date', test: isDate },
  { name: 'time', test: (value) => TIME.test(value) },
  {
    name: 'uuid',
    test: (value) =>
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(value),
  },
  {
    name: 'ipv4',
    test: (value) =>
      /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(value),
  },
  { name: 'email', test: (value) => /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(value) },
  { name: 'uri', test: (value) => /^[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s]+$/.test(value) },
];

function detectFormat(value: string): string | null {
  return FORMATS.find((format) => format.test(value))?.name ?? null;
}

function typeOf(value: unknown): TypeName {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  if (typeof value === 'string') return 'string';
  if (typeof value === 'boolean') return 'boolean';
  return 'object';
}

function merge(into: Shape, from: Shape): Shape {
  for (const type of from.types) into.types.add(type);
  if (from.format !== undefined) {
    into.format = into.format === undefined || into.format === from.format ? from.format : null;
  }
  if (from.object) {
    if (!into.object) into.object = from.object;
    else {
      into.object.count += from.object.count;
      for (const [key, shape] of from.object.properties) {
        const existing = into.object.properties.get(key);
        into.object.properties.set(key, existing ? merge(existing, shape) : shape);
        into.object.seen.set(
          key,
          (into.object.seen.get(key) ?? 0) + (from.object.seen.get(key) ?? 0),
        );
      }
    }
  }
  if (from.items !== undefined) {
    if (into.items === undefined || into.items === null) into.items = from.items;
    else if (from.items !== null) into.items = merge(into.items, from.items);
  }
  return into;
}

function infer(value: unknown, depth: number, options: Options): Shape {
  if (depth > MAX_DEPTH) throw new ToolError(s.tooDeep(MAX_DEPTH));
  const type = typeOf(value);
  const shape: Shape = { types: new Set([type]) };
  if (type === 'string') shape.format = options.formats ? detectFormat(value as string) : null;
  if (type === 'array') {
    shape.items = null;
    for (const item of value as unknown[]) {
      const itemShape = infer(item, depth + 1, options);
      shape.items = shape.items === null ? itemShape : merge(shape.items, itemShape);
    }
  }
  if (type === 'object') {
    const properties = new Map<string, Shape>();
    const seen = new Map<string, number>();
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      properties.set(key, infer(child, depth + 1, options));
      seen.set(key, 1);
    }
    shape.object = { properties, seen, count: 1 };
  }
  return shape;
}

/** A plain record that keeps keys such as __proto__ as ordinary keys. */
function record(entries: [string, unknown][]): Record<string, unknown> {
  const out = Object.create(null) as Record<string, unknown>;
  for (const [key, value] of entries) {
    Object.defineProperty(out, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

type Counts = { properties: number; objects: number };

function emit(shape: Shape, options: Options, counts: Counts): Record<string, unknown> {
  const types = new Set(shape.types);
  if (types.has('number')) types.delete('integer');
  const ordered = TYPE_ORDER.filter((type) => types.has(type));
  const entries: [string, unknown][] = [['type', ordered.length === 1 ? ordered[0] : ordered]];
  if (types.has('string') && typeof shape.format === 'string')
    entries.push(['format', shape.format]);
  if (shape.object) {
    const { properties, seen, count } = shape.object;
    counts.objects += count;
    counts.properties += properties.size;
    entries.push([
      'properties',
      record([...properties].map(([key, child]) => [key, emit(child, options, counts)])),
    ]);
    if (options.required) {
      const required = [...seen].filter(([, times]) => times === count).map(([key]) => key);
      if (required.length > 0) entries.push(['required', required]);
    }
    if (options.noExtra) entries.push(['additionalProperties', false]);
  }
  if (shape.items) entries.push(['items', emit(shape.items, options, counts)]);
  return record(entries);
}

export type SchemaResult = { output: string; summary: string };

export function generateSchema(input: string, options: Options): SchemaResult {
  let value: unknown;
  try {
    value = JSON.parse(input);
  } catch (error) {
    if (error instanceof RangeError) throw new ToolError(s.tooDeep(MAX_DEPTH));
    throw new ToolError(s.invalidJson, {
      detail: error instanceof Error ? error.message : undefined,
    });
  }

  let shape: Shape;
  let examples = 0;
  if (options.samples) {
    if (!Array.isArray(value)) throw new ToolError(s.notAnArray);
    if (value.length === 0) throw new ToolError(s.emptyArray);
    examples = value.length;
    shape = infer(value, 0, options).items ?? { types: new Set() };
  } else {
    shape = infer(value, 0, options);
  }

  const counts: Counts = { properties: 0, objects: 0 };
  const body = emit(shape, options, counts);
  const schema = record([['$schema', DRAFT], ...Object.entries(body)]);
  const summary = options.samples
    ? `${s.fromExamples(examples)} ${s.inferred(counts.properties, counts.objects)}`
    : s.inferred(counts.properties, counts.objects);
  return { output: `${JSON.stringify(schema, null, 2)}\n`, summary };
}
