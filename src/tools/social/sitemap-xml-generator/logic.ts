import { ToolError } from '@/lib/errors';
import type { Tone } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Limits set by the sitemaps.org protocol. */
export const MAX_URLS = 50_000;
export const MAX_URL_LENGTH = 2048;

const FREQUENCIES = new Set(['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never']);

export type SitemapEntry = {
  loc: string;
  lastmod?: string;
  changefreq?: string;
  priority?: string;
};

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * True for the W3C Datetime forms sitemaps accept: YYYY, YYYY-MM, YYYY-MM-DD,
 * and a date with hh:mm, optional seconds and fraction, and a time zone.
 */
export function isW3cDate(text: string): boolean {
  const match =
    /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-](\d{2}):(\d{2})))?)?)?$/.exec(
      text,
    );
  if (!match) return false;
  const [, y, mo, d, h, mi, sec, , zh, zm] = match;
  const year = Number(y);
  if (mo !== undefined) {
    const month = Number(mo);
    if (month < 1 || month > 12) return false;
    if (d !== undefined) {
      const day = Number(d);
      if (day < 1 || day > daysInMonth(year, month)) return false;
    }
  }
  if (h !== undefined && Number(h) > 23) return false;
  if (mi !== undefined && Number(mi) > 59) return false;
  if (sec !== undefined && Number(sec) > 59) return false;
  if (zh !== undefined && Number(zh) > 23) return false;
  if (zm !== undefined && Number(zm) > 59) return false;
  return true;
}

/** The local calendar date as YYYY-MM-DD. */
export function localDate(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normaliseUrl(text: string, line: number): URL {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new ToolError(s.badUrl(line, text));
  }
  // The URL parser accepts a comma in a host name; DNS never does, and it means a CSV cell leaked in.
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    !url.hostname ||
    url.hostname.includes(',')
  ) {
    throw new ToolError(s.badUrl(line, text));
  }
  return url;
}

function priorityOf(token: string): string | null {
  if (!/^(?:0(?:\.\d+)?|1(?:\.0+)?|\.\d+)$/.test(token)) return null;
  // Kept as written (the protocol allows any precision), with a leading zero added.
  return token.startsWith('.') ? `0${token}` : token;
}

function isValueToken(token: string): boolean {
  return priorityOf(token) !== null || FREQUENCIES.has(token.toLowerCase()) || isW3cDate(token);
}

/** Reads the pasted lines: an address, then optional date, frequency and priority. */
export function parseLines(text: string): { entries: SitemapEntry[]; duplicates: number } {
  const entries: SitemapEntry[] = [];
  const seen = new Set<string>();
  let duplicates = 0;
  const lines = text.split(/\r\n|\r|\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const raw = (lines[index] ?? '').trim();
    if (!raw || raw.startsWith('#')) continue;
    const line = index + 1;
    let tokens = raw.split(/\s+/);
    // A CSV row: commas separate the cells, but only when every cell after the
    // first is a value and one is a full date or a frequency, since an address
    // may hold a comma in its path, as in /archive,2024 or /page,1.
    if (tokens.length === 1 && raw.includes(',')) {
      const cells = raw.split(',').map((cell) => cell.trim());
      const values = cells.slice(1);
      if (
        values.every((cell) => !cell || isValueToken(cell)) &&
        values.some((cell) => FREQUENCIES.has(cell.toLowerCase()) || /^\d{4}-/.test(cell))
      ) {
        tokens = cells.filter(Boolean);
      }
    }
    const [first = '', ...rest] = tokens;
    const url = normaliseUrl(first, line);
    const loc = url.href;
    if (loc.length >= MAX_URL_LENGTH) throw new ToolError(s.tooLongUrl(line));
    const entry: SitemapEntry = { loc };
    for (const token of rest) {
      const lower = token.toLowerCase();
      const priority = priorityOf(token);
      let key: 'lastmod' | 'changefreq' | 'priority';
      let value: string;
      if (priority !== null) {
        key = 'priority';
        value = priority;
      } else if (FREQUENCIES.has(lower)) {
        key = 'changefreq';
        value = lower;
      } else if (isW3cDate(token)) {
        key = 'lastmod';
        value = token;
      } else {
        throw new ToolError(s.badToken(line, token));
      }
      if (entry[key] !== undefined) throw new ToolError(s.repeatedToken(line, token));
      entry[key] = value;
    }
    if (seen.has(loc)) {
      duplicates += 1;
      continue;
    }
    seen.add(loc);
    entries.push(entry);
    if (entries.length > MAX_URLS) {
      throw new ToolError(s.tooMany(countAddresses(lines)));
    }
  }
  if (entries.length === 0) throw new ToolError(s.noAddresses);
  return { entries, duplicates };
}

function countAddresses(lines: string[]): number {
  return lines.filter((line) => {
    const text = line.trim();
    return text !== '' && !text.startsWith('#');
  }).length;
}

export function renderSitemap(entries: SitemapEntry[]): string {
  const out = [
    code`<?xml version="1.0" encoding="UTF-8"?>`,
    code`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
  ];
  for (const entry of entries) {
    out.push(code`  <url>`);
    out.push(code`    <loc>${escapeXml(entry.loc)}</loc>`);
    if (entry.lastmod) out.push(code`    <lastmod>${entry.lastmod}</lastmod>`);
    if (entry.changefreq) out.push(code`    <changefreq>${entry.changefreq}</changefreq>`);
    if (entry.priority) out.push(code`    <priority>${entry.priority}</priority>`);
    out.push(code`  </url>`);
  }
  out.push(code`</urlset>`);
  return out.join('\n') + '\n';
}

export type SitemapResult = { output: string; notice: { tone: Tone; text: string } };

export function transform(input: string, options: Options, now: Date = new Date()): SitemapResult {
  let defaultLastmod: string | undefined;
  if (options.lastmod === 'today') defaultLastmod = localDate(now);
  else if (options.lastmod === 'date') {
    const value = options.lastmodValue.trim();
    if (!isW3cDate(value)) throw new ToolError(s.badDate(value));
    defaultLastmod = value;
  }
  const { entries, duplicates } = parseLines(input);
  const filled = entries.map((entry) => ({
    loc: entry.loc,
    lastmod: entry.lastmod ?? defaultLastmod,
    changefreq:
      entry.changefreq ?? (options.changefreq === 'omit' ? undefined : options.changefreq),
    priority: entry.priority ?? (options.priority === 'omit' ? undefined : options.priority),
  }));
  const hosts = new Set(filled.map((entry) => new URL(entry.loc).host)).size;
  const parts = [s.summary(filled.length)];
  if (duplicates > 0) parts.push(s.duplicates(duplicates));
  if (hosts > 1) parts.push(s.hosts(hosts));
  return {
    output: renderSitemap(filled),
    notice: { tone: hosts > 1 ? 'warn' : 'ok', text: s.combined(parts) },
  };
}
