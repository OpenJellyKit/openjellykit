import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { s } from './strings';
import { ALIASES, mimeIndex } from './table';

export const MAX_LINES = 500;

export type Lookup =
  | { query: string; kind: 'extension'; ext: string; types: string[] }
  | { query: string; kind: 'type'; type: string; alias?: string; exts: string[] | null }
  | { query: string; kind: 'wildcard'; prefix: string; types: string[] };

const TYPE_PATTERN = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/(?:\*|[a-z0-9][a-z0-9!#$&^_.+-]*)$/;

/**
 * Looks up one line: a MIME type ("image/png", parameters ignored), a
 * wildcard ("image/*"), or an extension in any of the forms people paste
 * (".png", "png", "photo.PNG", "C:\\photos\\a.png").
 */
export function lookupOne(line: string): Lookup {
  const query = line.trim();
  const lower = query.toLowerCase();
  const { extsByType, typesByExt, types } = mimeIndex();

  if (lower.includes('/') && !lower.includes('\\')) {
    const bare = lower.split(';')[0]?.trim() ?? '';
    if (TYPE_PATTERN.test(bare)) {
      if (bare.endsWith('/*')) {
        const prefix = bare.slice(0, -1);
        return {
          query,
          kind: 'wildcard',
          prefix,
          types: types.filter((t) => t.startsWith(prefix)),
        };
      }
      const standard = Object.hasOwn(ALIASES, bare) ? ALIASES[bare] : undefined;
      if (standard)
        return {
          query,
          kind: 'type',
          type: standard,
          alias: bare,
          exts: extsByType.get(standard) ?? [],
        };
      const exts = extsByType.get(bare);
      if (exts) return { query, kind: 'type', type: bare, exts };
      // "photos/a.png" also fits the type pattern; read it as a path when its extension is known.
      const pathExt = /\.([a-z0-9][a-z0-9_+-]*)$/.exec(bare)?.[1];
      const pathTypes = pathExt ? typesByExt.get(pathExt) : undefined;
      if (pathExt && pathTypes) return { query, kind: 'extension', ext: pathExt, types: pathTypes };
      return { query, kind: 'type', type: bare, exts: null };
    }
  }

  const name = lower.split(/[\\/]/).pop() ?? '';
  const dot = name.lastIndexOf('.');
  const ext = (dot >= 0 ? name.slice(dot + 1) : name).trim();
  if (!/^[a-z0-9][a-z0-9_+-]*$/.test(ext)) throw new ToolError(s.notAQuery(query));
  return { query, kind: 'extension', ext, types: typesByExt.get(ext) ?? [] };
}

function found(item: Lookup): boolean {
  if (item.kind === 'extension' || item.kind === 'wildcard') return item.types.length > 0;
  return item.exts !== null;
}

function extList(exts: readonly string[]): string {
  return exts.length > 0 ? exts.map((e) => `.${e}`).join(' ') : s.none;
}

/** Looks up every non-empty line and lays the answers out as one table. */
export function lookup(text: string): Readout {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length === 0) return { sections: [] };
  if (lines.length > MAX_LINES) throw new ToolError(s.tooManyLines(MAX_LINES));
  const { extsByType } = mimeIndex();
  const rows: string[][] = [];
  const notes: ReadoutSection[] = [];
  let hits = 0;

  for (const line of lines) {
    let item: Lookup;
    try {
      item = lookupOne(line);
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      rows.push([line.trim(), s.notFound, '']);
      notes.push({ kind: 'note', tone: 'warn', text: error.message });
      continue;
    }
    if (found(item)) hits++;
    if (item.kind === 'extension') {
      if (item.types.length === 0) {
        rows.push([item.query, s.notFound, '']);
        notes.push({ kind: 'note', tone: 'warn', text: s.unknownNote(item.query) });
      } else {
        for (const type of item.types)
          rows.push([item.query, type, extList(extsByType.get(type) ?? [])]);
      }
    } else if (item.kind === 'type') {
      if (item.exts === null) {
        rows.push([item.query, s.notFound, '']);
        notes.push({ kind: 'note', tone: 'warn', text: s.unknownNote(item.query) });
      } else {
        rows.push([item.query, item.type, extList(item.exts)]);
        if (item.alias)
          notes.push({ kind: 'note', tone: 'info', text: s.aliasNote(item.alias, item.type) });
      }
    } else if (item.types.length === 0) {
      rows.push([item.query, s.notFound, '']);
      notes.push({ kind: 'note', tone: 'warn', text: s.unknownNote(item.query) });
    } else {
      for (const type of item.types) {
        rows.push([item.query, type, extList(extsByType.get(type) ?? [])]);
      }
      notes.push({
        kind: 'note',
        tone: 'info',
        text: s.wildcardNote(item.query, item.types.length),
      });
    }
  }

  const total = lines.length;
  return {
    summary: {
      tone: hits === total ? 'ok' : hits === 0 ? 'warn' : 'info',
      text: s.summary(hits, total),
    },
    sections: [
      { kind: 'table', title: s.results, columns: [s.colQuery, s.colMime, s.colExtensions], rows },
      ...notes,
    ],
  };
}
