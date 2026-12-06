import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { BuilderOptions } from './options';
import { s } from './strings';

export type Row = { name: string; value: string; line: number };
export type Built = { output: string; parameters: number; names: number };

/** Reads name=value lines. Spaces around the name and value are dropped; blank lines are skipped. */
export function parseRows(text: string): Row[] {
  const rows: Row[] = [];
  text.split(/\r\n|\r|\n/).forEach((raw, index) => {
    if (!raw.trim()) return;
    const equals = raw.indexOf('=');
    const name = (equals < 0 ? raw : raw.slice(0, equals)).trim();
    if (!name) throw new ToolError(s.noName(index + 1));
    rows.push({ name, value: equals < 0 ? '' : raw.slice(equals + 1).trim(), line: index + 1 });
  });
  return rows;
}

function encoder(spaces: BuilderOptions['spaces']) {
  return (text: string, line: number): string => {
    let encoded: string;
    try {
      encoded = encodeURIComponent(text);
    } catch {
      throw new ToolError(s.loneSurrogate(line));
    }
    return spaces === 'plus' ? encoded.replace(/%20/g, '+') : encoded;
  };
}

/** Groups values by name, keeping the order in which each name first appears. */
function group(rows: Row[]): Map<string, Row[]> {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const list = groups.get(row.name);
    if (list) list.push(row);
    else groups.set(row.name, [row]);
  }
  return groups;
}

export function buildQuery(rows: Row[], options: BuilderOptions): string {
  const encode = encoder(options.spaces);
  if (options.arrays === 'repeat') {
    return rows
      .map((row) => code`${encode(row.name, row.line)}=${encode(row.value, row.line)}`)
      .join('&');
  }
  const pairs: string[] = [];
  for (const [name, list] of group(rows)) {
    const key = encode(name, list[0]?.line ?? 0);
    const values = list.map((row) => encode(row.value, row.line));
    if (list.length === 1) {
      for (const value of values) pairs.push(code`${key}=${value}`);
    } else if (options.arrays === 'comma') {
      pairs.push(code`${key}=${values.join(',')}`);
    } else {
      values.forEach((value, index) => {
        pairs.push(
          options.arrays === 'brackets' ? code`${key}[]=${value}` : code`${key}[${index}]=${value}`,
        );
      });
    }
  }
  return pairs.join('&');
}

/** Adds a query to a base URL, after any query it has and before its fragment. */
export function attach(base: string, query: string): string {
  const trimmed = base.trim();
  if (!trimmed) return query ? code`?${query}` : '';
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(url.protocol);
  } catch {
    throw new ToolError(s.badBase, { detail: s.badBaseDetail });
  }
  if (!query) return trimmed;
  const hash = trimmed.indexOf('#');
  const head = hash < 0 ? trimmed : trimmed.slice(0, hash);
  const fragment = hash < 0 ? '' : trimmed.slice(hash);
  const joiner = !head.includes('?') ? '?' : /[?&]$/.test(head) ? '' : '&';
  return code`${head}${joiner}${query}${fragment}`;
}

export function build(text: string, options: BuilderOptions): Built {
  const rows = parseRows(text);
  return {
    output: attach(options.base, buildQuery(rows, options)),
    parameters: rows.length,
    names: new Set(rows.map((row) => row.name)).size,
  };
}
