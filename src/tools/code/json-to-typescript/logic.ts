import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/**
 * Infers TypeScript declarations from a JSON sample.
 *
 * Every value is reduced to a shape. The shapes of the elements of an array
 * are merged into one: objects into a single object whose keys are the union
 * of all keys (a key missing from some elements becomes optional), arrays into
 * one array, and different kinds into a union. Each distinct object shape gets
 * a named declaration, named after the key it sits under.
 */

type Field = { shape: Shape; count: number };

type Shape =
  | { k: 'string' | 'number' | 'boolean' | 'null' | 'never' }
  | { k: 'array'; of: Shape }
  | { k: 'object'; fields: Map<string, Field>; count: number }
  | { k: 'union'; members: Shape[] };

export const MAX_DEPTH = 256;

const ORDER = ['object', 'array', 'string', 'number', 'boolean', 'null'] as const;

function members(shape: Shape): Shape[] {
  if (shape.k === 'union') return shape.members;
  if (shape.k === 'never') return [];
  return [shape];
}

type ObjectShape = Extract<Shape, { k: 'object' }>;
type ArrayShape = Extract<Shape, { k: 'array' }>;

// All objects are merged in one pass: merging them two at a time copies the
// growing key set for every element, which is quadratic when keys differ.
function mergeObjects(objects: ObjectShape[]): ObjectShape {
  const grouped = new Map<string, { shapes: Shape[]; count: number }>();
  let count = 0;
  for (const object of objects) {
    count += object.count;
    for (const [key, field] of object.fields) {
      let group = grouped.get(key);
      if (!group) {
        group = { shapes: [], count: 0 };
        grouped.set(key, group);
      }
      group.shapes.push(field.shape);
      group.count += field.count;
    }
  }
  const fields = new Map<string, Field>();
  for (const [key, group] of grouped) {
    const shape = group.shapes.length === 1 ? group.shapes[0] : mergeAll(group.shapes);
    fields.set(key, { shape: shape ?? { k: 'never' }, count: group.count });
  }
  return { k: 'object', fields, count };
}

/** The shape that describes every value of `a` and every value of `b`. */
export function merge(a: Shape, b: Shape): Shape {
  return mergeAll([a, b]);
}

/** The shape that describes every value of every shape given. */
export function mergeAll(shapes: Shape[]): Shape {
  const objects: ObjectShape[] = [];
  const arrays: ArrayShape[] = [];
  const primitives = new Set<string>();
  for (const shape of shapes) {
    for (const member of members(shape)) {
      if (member.k === 'object') objects.push(member);
      else if (member.k === 'array') arrays.push(member);
      else if (member.k !== 'union' && member.k !== 'never') primitives.add(member.k);
    }
  }
  const object = objects.length > 1 ? mergeObjects(objects) : objects[0];
  const array: ArrayShape | undefined =
    arrays.length > 1 ? { k: 'array', of: mergeAll(arrays.map((item) => item.of)) } : arrays[0];
  const result: Shape[] = [];
  for (const kind of ORDER) {
    if (kind === 'object' && object) result.push(object);
    else if (kind === 'array' && array) result.push(array);
    else if (primitives.has(kind)) result.push({ k: kind } as Shape);
  }
  if (result.length === 0) return { k: 'never' };
  if (result.length === 1) return result[0] ?? { k: 'never' };
  return { k: 'union', members: result };
}

export function infer(value: unknown, depth = 0): Shape {
  if (depth > MAX_DEPTH) {
    throw new ToolError(s.tooDeep, { detail: s.tooDeepDetail(MAX_DEPTH) });
  }
  if (value === null) return { k: 'null' };
  if (typeof value === 'string') return { k: 'string' };
  if (typeof value === 'number') return { k: 'number' };
  if (typeof value === 'boolean') return { k: 'boolean' };
  if (Array.isArray(value)) {
    return { k: 'array', of: mergeAll(value.map((item: unknown) => infer(item, depth + 1))) };
  }
  const fields = new Map<string, Field>();
  for (const key of Object.keys(value as object)) {
    fields.set(key, {
      shape: infer((value as Record<string, unknown>)[key], depth + 1),
      count: 1,
    });
  }
  return { k: 'object', fields, count: 1 };
}

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

// Global types a generated name must not hide.
const RESERVED = new Set([
  'Array',
  'Boolean',
  'Date',
  'Error',
  'Function',
  'Map',
  'Number',
  'Object',
  'Promise',
  'Record',
  'RegExp',
  'Set',
  'String',
  'Symbol',
  'Partial',
  'Required',
  'Readonly',
  'Pick',
  'Omit',
]);

const KEYWORDS = new Set([
  'any',
  'boolean',
  'never',
  'null',
  'number',
  'object',
  'string',
  'unknown',
  'void',
]);

/** "shipping_address" -> "ShippingAddress"; "日本" -> "日本"; "" -> "". */
export function pascalCase(key: string): string {
  return key
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((part) => (part[0] ?? '').toUpperCase() + part.slice(1))
    .join('');
}

/** "categories" -> "category", "addresses" -> "address", "items" -> "item". */
export function singular(word: string): string {
  if (/ies$/i.test(word) && word.length > 3) return `${word.slice(0, -3)}y`;
  if (/(ss|x|ch|sh)es$/i.test(word)) return word.slice(0, -2);
  if (/[^s]s$/i.test(word)) return word.slice(0, -1);
  return '';
}

function propertyName(key: string): string {
  return IDENTIFIER.test(key) ? key : JSON.stringify(key);
}

type Declaration = { name: string; shape: Extract<Shape, { k: 'object' }> };

export type TypesResult = { output: string; count: number };

export function jsonToTypeScript(input: string, options: Options): TypesResult {
  if (input.trim() === '') return { output: '', count: 0 };
  const rootName = options.rootName.trim() || code`Root`;
  if (!IDENTIFIER.test(rootName) || KEYWORDS.has(rootName)) {
    throw new ToolError(s.badRootName(rootName), { detail: s.badRootNameDetail });
  }
  let value: unknown;
  try {
    value = JSON.parse(input);
  } catch (error) {
    if (error instanceof RangeError) {
      throw new ToolError(s.tooDeep, { detail: s.tooDeepDetail(MAX_DEPTH) });
    }
    throw new ToolError(s.invalidJson, {
      detail: error instanceof Error ? error.message : undefined,
    });
  }
  const shape = infer(value);

  const declarations: Declaration[] = [];
  const bySignature = new Map<string, string>();
  const used = new Set<string>([rootName]);
  const signatures = new WeakMap<Shape, string>();

  function signature(node: Shape): string {
    const cached = signatures.get(node);
    if (cached !== undefined) return cached;
    let result: string;
    if (node.k === 'array') result = `${signature(node.of)}[]`;
    else if (node.k === 'union') result = node.members.map(signature).join('|');
    else if (node.k === 'object') {
      result = `{${[...node.fields]
        .map(
          ([key, field]) =>
            `${JSON.stringify(key)}${field.count < node.count ? '?' : ''}:${signature(field.shape)}`,
        )
        .join(',')}}`;
    } else result = node.k;
    signatures.set(node, result);
    return result;
  }

  function uniqueName(base: string): string {
    let name = base;
    if (!IDENTIFIER.test(name) && !/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(name)) name = `T${name}`;
    if (RESERVED.has(name) || KEYWORDS.has(name.toLowerCase())) name = `${name}Data`;
    let candidate = name;
    for (let n = 2; used.has(candidate); n++) candidate = `${name}${n}`;
    used.add(candidate);
    return candidate;
  }

  function nameFor(node: Extract<Shape, { k: 'object' }>, hint: string, fixed?: string): string {
    const sig = signature(node);
    const existing = bySignature.get(sig);
    if (existing && !fixed) return existing;
    const name = fixed ?? uniqueName(hint);
    bySignature.set(sig, name);
    declarations.push({ name, shape: node });
    return name;
  }

  function typeOf(node: Shape, hint: string, parenthesize = false): string {
    switch (node.k) {
      case 'never':
        return 'unknown';
      case 'object':
        if (node.fields.size === 0) return code`Record<string, unknown>`;
        return nameFor(node, hint);
      case 'array': {
        const item = typeOf(node.of, singularHint(hint), true);
        return `${item}[]`;
      }
      case 'union': {
        const text = node.members.map((member) => typeOf(member, hint, true)).join(' | ');
        return parenthesize ? `(${text})` : text;
      }
      default:
        return node.k;
    }
  }

  function singularHint(hint: string): string {
    const one = singular(hint);
    return one ? pascalCase(one) : `${hint}Item`;
  }

  const keyword = options.exportTypes ? code`export ` : '';
  const ro = options.readonly ? code`readonly ` : '';
  const blocks: string[] = [];

  if (shape.k === 'object' && shape.fields.size > 0) {
    nameFor(shape, rootName, rootName);
  } else {
    blocks.push(code`${keyword}type ${rootName} = ${typeOf(shape, rootName)};`);
  }

  // Declarations are added while earlier ones are written, so this walks a growing list.
  for (let index = 0; index < declarations.length; index++) {
    const declaration = declarations[index];
    if (!declaration) continue;
    const { name, shape: node } = declaration;
    const lines: string[] = [];
    for (const [key, field] of node.fields) {
      const optional = field.count < node.count ? '?' : '';
      const hint = pascalCase(key) || `${name}Field`;
      lines.push(`  ${ro}${propertyName(key)}${optional}: ${typeOf(field.shape, hint)};`);
    }
    const body = lines.join('\n');
    blocks.push(
      options.declaration === 'interface'
        ? code`${keyword}interface ${name} {\n${body}\n}`
        : code`${keyword}type ${name} = {\n${body}\n};`,
    );
  }

  const count = blocks.length;
  return { output: `${blocks.join('\n\n')}\n`, count };
}
