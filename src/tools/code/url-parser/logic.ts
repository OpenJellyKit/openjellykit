import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

const DEFAULT_PORTS: Record<string, string> = {
  'http:': '80',
  'https:': '443',
  'ws:': '80',
  'wss:': '443',
  'ftp:': '21',
};

/** Rows of a table are capped so a pathological URL cannot flood the page. */
export const MAX_ROWS = 500;

/** Percent-decoding that keeps a malformed sequence as written rather than failing. */
export function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text.replace(/(%[0-9A-Fa-f]{2})+/g, (run) => {
      try {
        return decodeURIComponent(run);
      } catch {
        return run;
      }
    });
  }
}

export type ParsedUrl = { url: URL; assumedScheme: boolean; writtenHost: string | null };

/** Parses one URL. Text with no scheme that reads as a host and path is taken as https. */
export function parseUrl(text: string): ParsedUrl {
  const trimmed = text.trim();
  const lines = trimmed.split(/\r\n|\r|\n/).filter((line) => line.trim()).length;
  if (lines > 1) throw new ToolError(s.oneUrl(lines));
  let url: URL | null = null;
  let assumedScheme = false;
  // Tested before new URL(), which would read "example.com:8080" as the scheme "example.com:".
  if (/^[^\s/:?#]+\.[^\s/:?#]+(?::\d+)?(?:[/?#]\S*)?$/.test(trimmed)) {
    try {
      url = new URL(`https://${trimmed}`);
      assumedScheme = true;
    } catch {
      url = null;
    }
  }
  if (!url) {
    try {
      url = new URL(trimmed);
    } catch {
      url = null;
    }
  }
  if (!url) throw new ToolError(s.notAUrl, { detail: s.notAUrlDetail });
  const written = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/?#]*@)?(\[[^\]]*\]|[^:/?#]*)/i.exec(
    assumedScheme ? `https://${trimmed}` : trimmed,
  )?.[1];
  const writtenHost =
    written && written.toLowerCase() !== url.hostname.toLowerCase() ? written : null;
  return { url, assumedScheme, writtenHost };
}

function row(label: string, value: string, hint?: string): ReadoutRow {
  return value
    ? { label, value, mono: true, copy: true, ...(hint ? { hint } : {}) }
    : { label, value: s.notSet, tone: 'neutral' };
}

export function inspectUrl(text: string): Readout {
  const { url, assumedScheme, writtenHost } = parseUrl(text);
  const notes: ReadoutSection[] = [];
  if (assumedScheme) notes.push({ kind: 'note', tone: 'info', text: s.assumedScheme });
  if (url.password) notes.push({ kind: 'note', tone: 'warn', text: s.passwordWarning });

  const defaultPort = DEFAULT_PORTS[url.protocol];
  const rows: ReadoutRow[] = [
    row(s.protocol, url.protocol),
    row(s.username, safeDecode(url.username)),
    row(s.password, safeDecode(url.password)),
    row(s.hostname, url.hostname, writtenHost ? s.writtenAs(writtenHost) : undefined),
    url.port || !defaultPort ? row(s.port, url.port) : row(s.port, s.defaultPort(defaultPort)),
    row(s.origin, url.origin === 'null' ? '' : url.origin),
    row(s.path, url.pathname),
    row(s.query, url.search),
    row(s.fragment, url.hash),
  ];
  if (url.hash && safeDecode(url.hash) !== url.hash) {
    rows.push(row(s.fragmentDecoded, safeDecode(url.hash)));
  }
  rows.push(row(s.normalized, url.href));

  const sections: ReadoutSection[] = [...notes, { kind: 'rows', title: s.parts, rows }];

  // Only hierarchical paths (those starting with /) are made of segments.
  if (url.pathname.startsWith('/') && url.pathname !== '/') {
    const segments = url.pathname.slice(1).split('/');
    sections.push({
      kind: 'table',
      title: s.segments(segments.length),
      columns: [s.numberColumn, s.segmentColumn, s.decodedColumn],
      rows: segments
        .slice(0, MAX_ROWS)
        .map((segment, index) => [String(index + 1), segment, safeDecode(segment)]),
      numeric: [0],
    });
  }

  const parameters = [...url.searchParams];
  if (parameters.length > 0) {
    const counts = new Map<string, number>();
    for (const [name] of parameters) counts.set(name, (counts.get(name) ?? 0) + 1);
    const repeated = [...counts].filter(([, count]) => count > 1).map(([name]) => name);
    sections.push({
      kind: 'table',
      title: s.parameters(parameters.length),
      columns: [s.numberColumn, s.nameColumn, s.valueColumn],
      rows: parameters
        .slice(0, MAX_ROWS)
        .map(([name, value], index) => [String(index + 1), name, value]),
      numeric: [0],
    });
    if (parameters.length > MAX_ROWS) {
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.tooManyParameters(MAX_ROWS, parameters.length),
      });
    }
    if (repeated.length) {
      sections.push({ kind: 'note', tone: 'info', text: s.repeated(repeated.join(', ')) });
    }
  }

  return {
    summary: { tone: 'ok', text: s.summary(url.protocol.slice(0, -1)) },
    sections,
  };
}
