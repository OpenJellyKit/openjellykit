import {
  compareCodeUnits,
  isJsonObject,
  parseJson,
  stringifyJson,
  type JsonValue,
} from '@/engines/json-tree';
import type { Options } from './options';
import { s } from './strings';

export type SortOrder = Options['order'];

export const INDENTS: Record<Options['indent'], string> = {
  '2': '  ',
  '4': '    ',
  tab: '\t',
  min: '',
};

/** Case-insensitive, then by code units so that the order is total and stable. */
function compareAlpha(a: string, b: string): number {
  return compareCodeUnits(a.toLowerCase(), b.toLowerCase()) || compareCodeUnits(a, b);
}

const CHUNKS = /\d+|\D+/g;
const isDigit = (text: string) => text.charCodeAt(0) >= 48 && text.charCodeAt(0) <= 57;

/** Runs of ASCII digits compare by their value; everything else as in compareAlpha. */
function compareNatural(a: string, b: string): number {
  const left = a.toLowerCase().match(CHUNKS) ?? [];
  const right = b.toLowerCase().match(CHUNKS) ?? [];
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const x = left[i] ?? '';
    const y = right[i] ?? '';
    if (x === y) continue;
    if (isDigit(x) && isDigit(y)) {
      // Compare by length first, so that numbers of any size compare exactly.
      const xs = x.replace(/^0+/, '');
      const ys = y.replace(/^0+/, '');
      if (xs.length !== ys.length) return xs.length - ys.length;
      if (xs !== ys) return compareCodeUnits(xs, ys);
      return x.length - y.length;
    }
    return compareCodeUnits(x, y);
  }
  return left.length - right.length || compareCodeUnits(a, b);
}

export const COMPARERS: Record<SortOrder, (a: string, b: string) => number> = {
  alpha: compareAlpha,
  natural: compareNatural,
  strict: compareCodeUnits,
};

export type SortResult = { value: JsonValue; objects: number; keys: number };

/** Sorts the keys of every object at every depth. Arrays keep their order. */
export function sortKeys(value: JsonValue, order: SortOrder, descending: boolean): SortResult {
  const compare = COMPARERS[order];
  const direction = descending ? -1 : 1;
  let objects = 0;
  let keys = 0;
  const visit = (node: JsonValue): JsonValue => {
    if (Array.isArray(node)) return node.map(visit);
    if (!isJsonObject(node)) return node;
    objects++;
    keys += node.size;
    const names = [...node.keys()].sort((a, b) => direction * compare(a, b));
    return new Map(names.map((name) => [name, visit(node.get(name) ?? null)]));
  };
  return { value: visit(value), objects, keys };
}

export type SortNotice = { tone: 'ok' | 'warn'; text: string };

export function sortJsonText(
  input: string,
  options: Options,
): { output: string; notice: SortNotice } {
  const parsed = parseJson(input);
  const result = sortKeys(parsed.value, options.order, options.descending);
  const output = stringifyJson(result.value, INDENTS[options.indent]);
  const lines = [result.objects === 0 ? s.nothingToSort : s.sorted(result.objects, result.keys)];
  const first = parsed.firstDuplicate;
  if (first) lines.push(s.duplicates(parsed.duplicateKeys, first.key, first.line, first.column));
  return { output, notice: { tone: first ? 'warn' : 'ok', text: lines.join(' ') } };
}
