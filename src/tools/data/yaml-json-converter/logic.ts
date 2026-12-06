import type * as JsYaml from 'js-yaml';
import type { Document as YamlDocument } from 'js-yaml';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { lazyLib } from '@/lib/lazy';
import type { Options } from './options';
import { s } from './strings';

/** Most values the data may hold once aliases are expanded. */
export const MAX_VALUES = 1_000_000;
/** Deepest nesting the parser accepts, and the deepest the expanded data may reach. */
export const MAX_PARSE_DEPTH = 500;
export const MAX_HEIGHT = 1000;

const loadYaml = lazyLib(() => import('js-yaml'));

export type ConversionResult = { output: string; summary: string; warnings: string[] };

type Container = Record<string, unknown> | unknown[];

function isContainer(value: unknown): value is Container {
  return typeof value === 'object' && value !== null;
}

function children(value: Container): unknown[] {
  return Array.isArray(value) ? value : Object.values(value);
}

type Measure = { size: number; height: number; nonFinite: number; unsafe: number };

/**
 * Counts what the data becomes once every alias is copied in place, without
 * copying anything. A YAML file can make a few lines of aliases stand for
 * billions of values, or refer to itself, and JSON has no aliases.
 */
export function measure(roots: unknown[]): Measure {
  const memo = new Map<object, Measure>();
  const active = new Set<object>();
  const total: Measure = { size: 0, height: 0, nonFinite: 0, unsafe: 0 };

  const leaf = (value: unknown): Measure => ({
    size: 1,
    height: 1,
    nonFinite: typeof value === 'number' && !Number.isFinite(value) ? 1 : 0,
    unsafe:
      typeof value === 'number' && Number.isInteger(value) && !Number.isSafeInteger(value) ? 1 : 0,
  });
  const add = (into: Measure, part: Measure) => {
    into.size += part.size;
    into.height = Math.max(into.height, part.height + 1);
    into.nonFinite += part.nonFinite;
    into.unsafe += part.unsafe;
    if (into.size > MAX_VALUES) throw new ToolError(s.tooLarge(formatNumber(MAX_VALUES, 0)));
  };

  for (const root of roots) {
    if (!isContainer(root)) {
      add(total, leaf(root));
      continue;
    }
    const stack: { node: Container; kids: unknown[]; next: number; m: Measure }[] = [];
    const open = (node: Container) => {
      if (active.has(node)) throw new ToolError(s.cycle);
      if (stack.length >= MAX_HEIGHT) throw new ToolError(s.tooDeep(MAX_HEIGHT));
      active.add(node);
      stack.push({
        node,
        kids: children(node),
        next: 0,
        m: { size: 1, height: 1, nonFinite: 0, unsafe: 0 },
      });
    };
    open(root);
    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      if (top === undefined) break;
      if (top.next < top.kids.length) {
        const kid = top.kids[top.next++];
        if (!isContainer(kid)) add(top.m, leaf(kid));
        else {
          const known = memo.get(kid);
          if (known) add(top.m, known);
          else open(kid);
        }
        continue;
      }
      stack.pop();
      active.delete(top.node);
      memo.set(top.node, top.m);
      const parent = stack[stack.length - 1];
      add(parent ? parent.m : total, top.m);
    }
  }
  return total;
}

function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A copy with every mapping's keys in code-point order. Keys such as __proto__ stay plain keys. */
function sortedCopy(value: unknown): unknown {
  if (!isContainer(value)) return value;
  if (Array.isArray(value)) return value.map(sortedCopy);
  const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const key of Object.keys(value).sort(compareKeys)) {
    Object.defineProperty(out, key, {
      value: sortedCopy(value[key]),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

function parseError(error: unknown): ToolError {
  if (error instanceof ToolError) return error;
  const mark = (error as { mark?: { line?: number; column?: number } } | null)?.mark;
  const reason = (error as { reason?: unknown } | null)?.reason;
  const detail = typeof reason === 'string' ? reason : undefined;
  if (mark && typeof mark.line === 'number' && typeof mark.column === 'number') {
    return new ToolError(s.invalidAt(mark.line + 1, mark.column + 1), { detail, cause: error });
  }
  return new ToolError(s.invalid, { detail, cause: error });
}

function sortAst(yaml: typeof JsYaml, documents: YamlDocument[]): void {
  yaml.visit(documents, (node) => {
    if (node.kind === 'mapping') {
      node.items.sort((a, b) =>
        compareKeys(
          a.key.kind === 'scalar' ? a.key.value : '',
          b.key.kind === 'scalar' ? b.key.value : '',
        ),
      );
    }
  });
}

function mightHaveComments(text: string): boolean {
  return /(^|[ \t])#/m.test(text);
}

export async function convert(input: string, options: Options): Promise<ConversionResult> {
  const yaml = await loadYaml();
  let documents: unknown[];
  try {
    // YAML 1.2 dropped << merge keys, but CI files and Compose files depend on them.
    documents = yaml.loadAll(input, null, {
      maxDepth: MAX_PARSE_DEPTH,
      schema: yaml.CORE_SCHEMA.withTags(yaml.mergeTag),
    });
  } catch (error) {
    throw parseError(error);
  }
  if (documents.length === 0 || documents.every((document) => document === null)) {
    throw new ToolError(s.noDocuments);
  }
  const size = measure(documents);
  const indent = options.indent === '4' ? 4 : 2;
  const warnings: string[] = [];

  let output: string;
  if (options.to === 'json') {
    const value = documents.length === 1 ? documents[0] : documents;
    if (documents.length > 1) warnings.push(s.multipleToArray(documents.length));
    output = `${JSON.stringify(options.sortKeys ? sortedCopy(value) : value, null, indent)}\n`;
    if (size.nonFinite + size.unsafe > 0)
      warnings.push(s.lossyNumbers(size.nonFinite + size.unsafe));
  } else if (options.yamlStyle === 'keep') {
    let ast: YamlDocument[];
    try {
      ast = yaml.eventsToAst(yaml.parseEvents(input, { maxDepth: MAX_PARSE_DEPTH }), {
        source: input,
        schema: yaml.CORE_SCHEMA,
      });
    } catch (error) {
      throw parseError(error);
    }
    if (options.sortKeys) sortAst(yaml, ast);
    output = yaml.present(ast, { schema: yaml.CORE_SCHEMA, indent, lineWidth: -1 });
  } else {
    output = documents
      .map((document) =>
        yaml.dump(document, {
          indent,
          lineWidth: -1,
          noRefs: true,
          ...(options.sortKeys ? { transform: (ast: YamlDocument[]) => sortAst(yaml, ast) } : {}),
        }),
      )
      .join('---\n');
    if (size.unsafe > 0) warnings.push(s.roundedIntegers(size.unsafe));
  }

  if (mightHaveComments(input)) warnings.push(s.commentsDropped);
  return {
    output,
    summary: s.converted(documents.length, options.to === 'json' ? s.json : s.yaml),
    warnings,
  };
}
