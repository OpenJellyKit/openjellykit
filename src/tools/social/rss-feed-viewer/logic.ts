import { graphemes } from '@/engines/post-length';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection, Tone } from '@/lib/readout';
import { code } from '@/lib/strings';
import { readFeed, type Feed, type FeedItem } from './feed';
import type { Options } from './options';
import { s } from './strings';

export { readFeed } from './feed';

/**
 * The text of a feed file. A byte order mark wins; otherwise the encoding the
 * XML declaration names (older feeds use ISO-8859-1 or windows-1252), falling
 * back to UTF-8 when there is none or the browser does not know it.
 */
export function decodeFeedBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  const head = String.fromCharCode(...bytes.subarray(0, 200));
  const declared = /^<\?xml[^>]*?\sencoding\s*=\s*["']([A-Za-z][\w.:-]*)["']/.exec(head)?.[1];
  if (declared && !/^utf-?16/i.test(declared)) {
    try {
      return new TextDecoder(declared).decode(bytes);
    } catch {
      // An encoding the browser does not support: read it as UTF-8 below.
    }
  }
  return new TextDecoder().decode(bytes);
}

/** Rows of the items table, and of the problems table; the rest is counted in a note. */
export const MAX_TABLE_ROWS = 300;
/** Items shown with their summary. */
export const MAX_DETAILED_ITEMS = 10;
export const SUMMARY_CHARS = 280;

/** "2026-12-03 09:30 UTC". */
export function formatDate(time: number | null): string {
  if (time === null || !Number.isFinite(time)) return s.unknownDate;
  const iso = new Date(time).toISOString();
  return s.dateTime(iso.slice(0, 10), iso.slice(11, 16));
}

function clip(text: string, max: number): string {
  const parts = graphemes(text.length > max * 8 ? text.slice(0, max * 8) : text);
  return parts.length > max ? code`${parts.slice(0, max).join('').trimEnd()}…` : text;
}

function formatName(feed: Feed): string {
  if (feed.format === 'atom') return s.atom;
  if (feed.format === 'rss1') return s.rss1;
  return s.rss2(feed.version);
}

/** Items in the chosen order: newest first puts undated items last, keeping feed order among equals. */
export function orderItems(items: FeedItem[], order: Options['order']): FeedItem[] {
  if (order !== 'newest') return items;
  return [...items].sort((a, b) => {
    if (a.date === b.date) return a.index - b.index;
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    return b.date - a.date;
  });
}

function itemRows(item: FeedItem): ReadoutRow[] {
  const rows: ReadoutRow[] = [{ label: s.published, value: formatDate(item.date) }];
  if (item.link) rows.push({ label: s.link, value: item.link, mono: true, copy: true });
  if (item.author) rows.push({ label: s.author, value: item.author });
  if (item.summary) rows.push({ label: s.summary, value: clip(item.summary, SUMMARY_CHARS) });
  if (item.enclosure)
    rows.push({
      label: s.enclosure,
      value: s.enclosureValue(
        item.enclosure.url,
        item.enclosure.type,
        item.enclosure.length === null ? '' : formatBytes(item.enclosure.length),
      ),
      mono: true,
    });
  if (item.id && item.id !== item.link) rows.push({ label: s.id, value: item.id, mono: true });
  return rows;
}

export function inspect(text: string, options: Options): Readout {
  const feed = readFeed(text);
  const errors = feed.problems.filter((p) => p.severity === 'error').length;
  const warnings = feed.problems.length - errors;
  const name = formatName(feed);
  const itemCount = s.items(feed.items.length);
  let tone: Tone = 'ok';
  let summary = s.summaryClean(name, itemCount);
  if (errors > 0) {
    tone = 'danger';
    summary = s.summaryErrors(name, itemCount, s.errors(errors));
  } else if (warnings > 0) {
    tone = 'warn';
    summary = s.summaryWarnings(name, itemCount, s.warnings(warnings));
  }

  const newest = feed.items.reduce<number | null>(
    (max, item) => (item.date !== null && (max === null || item.date > max) ? item.date : max),
    null,
  );
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.statItems, value: formatNumber(feed.items.length, 0) },
        { label: s.statFormat, value: name },
        { label: s.statNewest, value: newest === null ? s.none : formatDate(newest) },
        { label: s.statProblems, value: formatNumber(feed.problems.length, 0) },
      ],
    },
  ];

  const channel: ReadoutRow[] = [{ label: s.feedTitle, value: feed.title || s.untitled }];
  if (feed.link) channel.push({ label: s.link, value: feed.link, mono: true, copy: true });
  if (feed.description)
    channel.push({ label: s.description, value: clip(feed.description, SUMMARY_CHARS) });
  if (feed.language) channel.push({ label: s.language, value: feed.language, mono: true });
  if (feed.updated !== null) channel.push({ label: s.updated, value: formatDate(feed.updated) });
  if (feed.generator) channel.push({ label: s.generator, value: feed.generator });
  sections.push({ kind: 'rows', title: s.channelTitle, rows: channel });

  if (feed.problems.length > 0) {
    const shown = feed.problems.slice(0, MAX_TABLE_ROWS);
    sections.push({
      kind: 'table',
      title: s.problemsTitle,
      columns: [s.colWhere, s.colLevel, s.colProblem],
      rows: shown.map((p) => [
        p.item === 0 ? s.whereChannel : s.whereItem(p.item),
        p.severity === 'error' ? s.error : s.warning,
        p.message,
      ]),
    });
    if (feed.problems.length > shown.length)
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.moreProblems(shown.length, feed.problems.length),
      });
  }

  const items = orderItems(feed.items, options.order);
  if (items.length === 0) {
    sections.push({ kind: 'note', tone: 'info', text: s.noItems });
    return { summary: { tone, text: summary }, sections };
  }

  const tableItems = items.slice(0, MAX_TABLE_ROWS);
  sections.push({
    kind: 'table',
    title: s.itemsTitle,
    columns: [s.colNumber, s.colTitle, s.colDate, s.colLink],
    rows: tableItems.map((item) => [
      String(item.index),
      clip(item.title || s.untitled, 120),
      formatDate(item.date),
      item.link,
    ]),
    numeric: [0],
  });
  if (items.length > tableItems.length)
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.moreItems(tableItems.length, items.length),
    });
  for (const item of items.slice(0, MAX_DETAILED_ITEMS)) {
    sections.push({
      kind: 'rows',
      title: s.itemTitle(item.index, clip(item.title || s.untitled, 120)),
      rows: itemRows(item),
    });
  }
  return { summary: { tone, text: summary }, sections };
}
