import type { Readout, ReadoutSection } from '@/lib/readout';
import type { ParserOptions } from './options';
import { s } from './strings';

export type Parameter = { name: string; value: string };
export type ParsedQuery = {
  /** False when the input was a URL without a ? part. */
  hasQuery: boolean;
  parameters: Parameter[];
  /** Percent sequences that are not valid UTF-8, kept as written. */
  malformed: number;
};

export const MAX_TABLE_ROWS = 1000;

/** Decodes runs of %XX; a run that is not valid UTF-8 stays as written and is counted. */
function decodePart(text: string, plusAsSpace: boolean, bad: { count: number }): string {
  const spaced = plusAsSpace ? text.replace(/\+/g, ' ') : text;
  return spaced.replace(/(?:%[0-9A-Fa-f]{2})+/g, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return decodeSalvaging(run, bad);
    }
  });
}

/** Decodes a run byte sequence by byte sequence, keeping each byte that starts no valid character. */
function decodeSalvaging(run: string, bad: { count: number }): string {
  let out = '';
  let at = 0;
  while (at < run.length) {
    let decoded: string | null = null;
    let used = 3;
    for (let bytes = 4; bytes >= 1 && decoded === null; bytes--) {
      try {
        decoded = decodeURIComponent(run.slice(at, at + bytes * 3));
        used = bytes * 3;
      } catch {
        decoded = null;
      }
    }
    if (decoded === null) {
      bad.count++;
      out += run.slice(at, at + 3);
    } else out += decoded;
    at += used;
  }
  return out;
}

/** The query part of a URL, or the text itself when it is a bare query string. */
export function queryPart(text: string): { query: string; hasQuery: boolean } {
  const trimmed = text.trim();
  const question = trimmed.indexOf('?');
  if (question < 0 && /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed))
    return { query: '', hasQuery: false };
  let query = question < 0 ? trimmed : trimmed.slice(question + 1);
  const hash = query.indexOf('#');
  if (hash >= 0) query = query.slice(0, hash);
  return { query, hasQuery: true };
}

/**
 * Splits a query string into name and value pairs, in order, the way a
 * browser's URLSearchParams does: on & (and here also on line breaks, for
 * pasted lists), at the first =, with + read as a space unless told not to.
 */
export function parseQuery(text: string, plusAsSpace = true): ParsedQuery {
  const { query, hasQuery } = queryPart(text);
  const bad = { count: 0 };
  const parameters: Parameter[] = [];
  for (const segment of query.split(/[&\r\n]/)) {
    if (!segment) continue;
    const equals = segment.indexOf('=');
    const name = equals < 0 ? segment : segment.slice(0, equals);
    const value = equals < 0 ? '' : segment.slice(equals + 1);
    parameters.push({
      name: decodePart(name, plusAsSpace, bad),
      value: decodePart(value, plusAsSpace, bad),
    });
  }
  return { hasQuery, parameters, malformed: bad.count };
}

/** Parameters as a JSON object; a repeated name holds a list of its values in order. */
export function toJson(parameters: Parameter[]): string {
  const grouped = new Map<string, string[]>();
  for (const { name, value } of parameters) {
    const values = grouped.get(name);
    if (values) values.push(value);
    else grouped.set(name, [value]);
  }
  // Object.fromEntries defines own properties, so a name like __proto__ stays a plain key.
  const object = Object.fromEntries(
    [...grouped].map(([name, values]) => [name, values.length === 1 ? values[0] : values]),
  );
  return JSON.stringify(object, null, 2);
}

export function inspectQuery(text: string, options: ParserOptions): Readout {
  const { hasQuery, parameters, malformed } = parseQuery(text, options.plusAsSpace);
  if (parameters.length === 0) {
    return {
      summary: { tone: 'neutral', text: hasQuery ? s.noParameters : s.noQuery },
      sections: [],
    };
  }

  const counts = new Map<string, number>();
  for (const { name } of parameters) counts.set(name, (counts.get(name) ?? 0) + 1);
  const repeated = [...counts].filter(([, count]) => count > 1).map(([name]) => name);

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.parameters, value: String(parameters.length) },
        { label: s.names, value: String(counts.size) },
        { label: s.repeatedNames, value: String(repeated.length) },
      ],
    },
  ];
  if (options.view === 'json') {
    sections.push({ kind: 'code', title: s.jsonTitle, text: toJson(parameters), wrap: true });
    if (repeated.length) sections.push({ kind: 'note', tone: 'info', text: s.jsonHint });
  } else {
    sections.push({
      kind: 'table',
      title: s.parameters,
      columns: [s.numberColumn, s.nameColumn, s.valueColumn],
      rows: parameters
        .slice(0, MAX_TABLE_ROWS)
        .map(({ name, value }, index) => [String(index + 1), name, value]),
      numeric: [0],
    });
    if (parameters.length > MAX_TABLE_ROWS) {
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.truncated(MAX_TABLE_ROWS, parameters.length),
      });
    }
  }
  if (repeated.length) {
    sections.push({ kind: 'note', tone: 'info', text: s.repeated(repeated.join(', ')) });
  }
  if (malformed) sections.push({ kind: 'note', tone: 'warn', text: s.malformed(malformed) });
  return { summary: { tone: 'ok', text: s.found(parameters.length) }, sections };
}
