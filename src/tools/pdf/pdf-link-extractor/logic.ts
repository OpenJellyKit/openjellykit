import { looksLikeFormula } from '@/engines/csv';
import { writeTable } from '@/engines/csv-table';
import { formatPageList } from '@/engines/pdf-inspect';
import { code } from '@/lib/strings';
import type { PDFObject } from 'pdf-lib';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** What the reader found on one page, before any option is applied. */
export type FoundLink =
  /** A link annotation to an address (URI action). */
  | { page: number; source: 'link'; uri: string }
  /** A link annotation to a page of this document; null when the destination is missing. */
  | { page: number; source: 'link'; toPage: number | null }
  /** A link annotation that runs a named action, a script or opens a file. */
  | { page: number; source: 'link'; action: string }
  /** An address written in the page's text. */
  | { page: number; source: 'text'; uri: string };

export type LinkKind = 'web' | 'email' | 'phone' | 'page' | 'file' | 'other';

export type LinkRow = {
  page: number;
  kind: LinkKind;
  /** The address as written, or "Page 4" for a jump within the document. */
  target: string;
  source: 'link' | 'text';
};

export type AddressRow = {
  kind: LinkKind;
  target: string;
  pages: number[];
  count: number;
  /** Seen as a clickable link, as text, or both. */
  seen: 'link' | 'text' | 'both';
};

/** Most rows a page will render; the CSV carries all. */
export const TABLE_ROWS = 500;
/** Most links read from one document, so a hostile file cannot exhaust memory. */
export const MAX_LINKS = 100_000;

/*
 * An address in running text: a scheme or "www." and then anything that is not
 * a space or a character that usually ends a URL in prose. Trailing
 * punctuation is trimmed afterwards. Emails are matched separately.
 */
const URL_IN_TEXT = /\b(?:(?:https?|ftp):\/\/|www\.)[^\s<>"'`{}|\\^]+/gi;
const TRAILING_CHAR = /[.,;:!?'"’”»]/u;
const LOCAL_CHAR = /^[\p{L}\p{N}._%+-]$/u;
const DOMAIN_CHAR = /^[\p{L}\p{N}.-]$/u;
const DOMAIN = /^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}$/u;
// The longest parts an address may have (RFC 5321), which also bounds the work per "@".
const MAX_LOCAL = 64;
const MAX_DOMAIN = 253;

/**
 * Email addresses, found from each "@" outwards rather than with one pattern:
 * a pattern that starts anywhere would rescan a long run of letters once per
 * letter, and a hostile page could make that take minutes.
 */
function findEmails(line: string): { at: number; address: string }[] {
  const found: { at: number; address: string }[] = [];
  for (let at = line.indexOf('@'); at !== -1; at = line.indexOf('@', at + 1)) {
    let start = at;
    while (start > 0 && at - start < MAX_LOCAL && LOCAL_CHAR.test(line[start - 1]!)) start -= 1;
    if (start > 0 && LOCAL_CHAR.test(line[start - 1]!)) continue;
    let end = at + 1;
    while (end < line.length && end - at <= MAX_DOMAIN && DOMAIN_CHAR.test(line[end]!)) end += 1;
    const local = line.slice(start, at).replace(/^\.+/, '');
    const domain = line.slice(at + 1, end).replace(/[.-]+$/, '');
    if (local === '' || !DOMAIN.test(domain)) continue;
    found.push({ at: at - local.length, address: `${local}@${domain}` });
  }
  return found;
}

function trimUrl(raw: string): string {
  // Moves an end index and counts brackets once: rescanning the address for
  // each bracket would freeze the page on a line ending in thousands of them.
  let end = raw.length;
  const trimPunctuation = () => {
    while (end > 0 && TRAILING_CHAR.test(raw[end - 1]!)) end -= 1;
  };
  trimPunctuation();
  // A closing bracket belongs to the URL only when it also opens one.
  for (const [open, close] of [
    ['(', ')'],
    ['[', ']'],
  ] as const) {
    let opens = 0;
    let closes = 0;
    for (let i = 0; i < end; i += 1) {
      if (raw[i] === open) opens += 1;
      else if (raw[i] === close) closes += 1;
    }
    while (end > 0 && raw[end - 1] === close && opens < closes) {
      end -= 1;
      closes -= 1;
      trimPunctuation();
    }
  }
  return raw.slice(0, end);
}

/** Web and email addresses written in a line of text, in order. */
export function findTextUrls(line: string): string[] {
  const found: { at: number; uri: string }[] = [];
  const taken: [number, number][] = [];
  for (const match of line.matchAll(URL_IN_TEXT)) {
    const uri = trimUrl(match[0]);
    if (/^www\.$/i.test(uri) || uri.length < 5) continue;
    found.push({ at: match.index, uri });
    taken.push([match.index, match.index + match[0].length]);
  }
  for (const { at, address } of findEmails(line)) {
    // An "@" inside a web address (https://site/@name) is part of that address.
    if (taken.some(([from, to]) => at >= from && at < to)) continue;
    found.push({ at, uri: code`mailto:${address}` });
  }
  return found.sort((a, b) => a.at - b.at).map((item) => item.uri);
}

/** The fields of a pdf.js link annotation this tool reads. */
export type LinkAnnotation = {
  subtype?: unknown;
  url?: unknown;
  unsafeUrl?: unknown;
  dest?: unknown;
  action?: unknown;
  attachment?: { filename?: unknown } | null;
};

/** Where a link annotation leads; `dest` still has to be resolved to a page. */
export type AnnotationTarget = { uri: string } | { dest: unknown } | { action: string };

/** What a pdf.js annotation links to, or null when it is not a link. */
export function annotationTarget(annotation: LinkAnnotation): AnnotationTarget | null {
  if (annotation.subtype !== 'Link') return null;
  const uri = typeof annotation.unsafeUrl === 'string' ? annotation.unsafeUrl : annotation.url;
  if (typeof uri === 'string' && uri.trim() !== '') return { uri: uri.trim() };
  if (annotation.dest !== undefined && annotation.dest !== null) return { dest: annotation.dest };
  if (typeof annotation.action === 'string') return { action: annotation.action };
  if (annotation.attachment && typeof annotation.attachment.filename === 'string') {
    return { action: annotation.attachment.filename };
  }
  // pdf.js reports no target for a link that runs a script, resets a form or
  // switches layers. Listed, not hidden: those are the links an audit is for.
  return { action: s.unnamedAction };
}

/** What an address points at, from its scheme. */
export function classify(uri: string): LinkKind {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(uri)?.[1]?.toLowerCase();
  if (scheme === undefined) return /^www\./i.test(uri) ? 'web' : 'file';
  if (scheme === 'http' || scheme === 'https' || scheme === 'ftp') return 'web';
  if (scheme === 'mailto') return 'email';
  if (scheme === 'tel' || scheme === 'sms') return 'phone';
  if (scheme === 'file') return 'file';
  return 'other';
}

/** The same address, however it was written: case of scheme and host, a trailing slash. */
export function sameAddressKey(uri: string): string {
  let key = uri.trim();
  if (/^www\./i.test(key)) key = code`http://${key}`;
  key = key.replace(/^https:\/\//i, code`http://`);
  const host = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]*)(.*)$/i.exec(key);
  if (host) key = host[1]!.toLowerCase() + host[2]!;
  else if (/^mailto:/i.test(key)) key = key.toLowerCase();
  return key.replace(/\/$/, '');
}

function rowOf(link: FoundLink): LinkRow {
  if ('uri' in link) {
    return { page: link.page, kind: classify(link.uri), target: link.uri, source: link.source };
  }
  if ('toPage' in link) {
    return {
      page: link.page,
      kind: 'page',
      target: link.toPage === null ? s.unknownPage : s.toPage(link.toPage),
      source: 'link',
    };
  }
  return { page: link.page, kind: 'other', target: link.action, source: 'link' };
}

/**
 * The rows to show, page by page in reading order. An address written in the
 * text of a page that also links to it there is listed once, as the link.
 */
export function linkRows(
  found: readonly FoundLink[],
  options: Pick<Options, 'textUrls' | 'internal'>,
): LinkRow[] {
  const linked = new Set<string>();
  for (const link of found) {
    if (link.source === 'link' && 'uri' in link)
      linked.add(`${link.page} ${sameAddressKey(link.uri)}`);
  }
  const seen = new Set<string>();
  const rows: LinkRow[] = [];
  for (const link of found) {
    if (link.source === 'text') {
      if (!options.textUrls) continue;
      const key = `${link.page} ${sameAddressKey(link.uri)}`;
      if (linked.has(key) || seen.has(key)) continue;
      seen.add(key);
    }
    if (!options.internal && 'toPage' in link) continue;
    rows.push(rowOf(link));
  }
  return rows.sort((a, b) => a.page - b.page);
}

/** One row per address, with every page it appears on, most used first. */
export function addressRows(rows: readonly LinkRow[]): AddressRow[] {
  const byKey = new Map<string, AddressRow>();
  for (const row of rows) {
    const key =
      row.kind === 'page' || row.kind === 'other'
        ? `${row.kind} ${row.target}`
        : sameAddressKey(row.target);
    const entry = byKey.get(key);
    if (!entry) {
      byKey.set(key, {
        kind: row.kind,
        target: row.target,
        pages: [row.page],
        count: 1,
        seen: row.source,
      });
      continue;
    }
    entry.count += 1;
    if (!entry.pages.includes(row.page)) entry.pages.push(row.page);
    if (entry.seen !== row.source) entry.seen = 'both';
    // Prefer the address as a clickable link wrote it.
    if (row.source === 'link' && entry.seen === 'both') entry.target = row.target;
  }
  return [...byKey.values()].sort(
    (a, b) => b.count - a.count || (a.pages[0] ?? 0) - (b.pages[0] ?? 0),
  );
}

function kindLabel(kind: LinkKind): string {
  return {
    web: s.web,
    email: s.email,
    phone: s.phone,
    page: s.pageLink,
    file: s.file,
    other: s.other,
  }[kind];
}

function seenLabel(seen: 'link' | 'text' | 'both'): string {
  return seen === 'link' ? s.clickable : seen === 'text' ? s.inText : s.both;
}

/** A cell a spreadsheet would run as a formula is written with a leading apostrophe. */
function safeCell(text: string): string {
  return looksLikeFormula(text) ? `'${text}` : text;
}

/** The rows as CSV (comma, CRLF, a header row), ready for a spreadsheet. */
export function linksCsv(rows: readonly LinkRow[], group: Options['group']): string {
  const table: string[][] =
    group === 'address'
      ? [
          [s.address, s.kind, s.pages, s.count, s.where],
          ...addressRows(rows).map((row) => [
            safeCell(row.target),
            kindLabel(row.kind),
            formatPageList(row.pages),
            String(row.count),
            seenLabel(row.seen),
          ]),
        ]
      : [
          [s.page, s.kind, s.address, s.where],
          ...rows.map((row) => [
            String(row.page),
            kindLabel(row.kind),
            safeCell(row.target),
            seenLabel(row.source),
          ]),
        ];
  return `${writeTable(table, { delimiter: 'comma', newline: '\r\n' })}\r\n`;
}

/** The report for the page. */
export function linksReadout(
  rows: readonly LinkRow[],
  pageCount: number,
  options: { group: Options['group']; truncated: boolean },
): Readout {
  const addresses = addressRows(rows);
  const sections: ReadoutSection[] = [];
  if (options.truncated) sections.push({ kind: 'note', tone: 'warn', text: s.tooMany(MAX_LINKS) });
  if (rows.length === 0) {
    return { summary: { tone: 'neutral', text: s.noLinks(pageCount) }, sections };
  }
  const pagesWithLinks = new Set(rows.map((row) => row.page)).size;
  sections.push({
    kind: 'stats',
    stats: [
      { label: s.links, value: rows.length.toLocaleString('en') },
      { label: s.addresses, value: addresses.length.toLocaleString('en') },
      {
        label: s.pagesWithLinks,
        value: pagesWithLinks.toLocaleString('en'),
        hint: s.pagesHint(pageCount),
      },
    ],
  });
  if (options.group === 'address') {
    sections.push({
      kind: 'table',
      title: s.addressTitle,
      columns: [s.address, s.kind, s.pages, s.count],
      rows: addresses
        .slice(0, TABLE_ROWS)
        .map((row) => [
          row.target,
          kindLabel(row.kind),
          formatPageList(row.pages),
          String(row.count),
        ]),
      numeric: [3],
    });
    if (addresses.length > TABLE_ROWS) {
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.shownFirst(TABLE_ROWS, addresses.length),
      });
    }
  } else {
    sections.push({
      kind: 'table',
      title: s.tableTitle,
      columns: [s.page, s.kind, s.address, s.where],
      rows: rows
        .slice(0, TABLE_ROWS)
        .map((row) => [String(row.page), kindLabel(row.kind), row.target, seenLabel(row.source)]),
      numeric: [0],
    });
    if (rows.length > TABLE_ROWS) {
      sections.push({ kind: 'note', tone: 'info', text: s.shownFirst(TABLE_ROWS, rows.length) });
    }
  }
  if (rows.some((row) => row.kind === 'other' || row.kind === 'file')) {
    sections.push({ kind: 'note', tone: 'warn', text: s.scriptNote });
  }
  return {
    summary: { tone: 'ok', text: s.found(rows.length, addresses.length) },
    sections,
  };
}

/** A two-page report with clickable links, a jump to page 2 and addresses typed in the text. */
export async function buildSamplePdf(): Promise<Uint8Array> {
  const lib = await import('pdf-lib');
  const document = await lib.PDFDocument.create();
  document.setTitle(s.sampleTitle);
  const font = await document.embedFont(lib.StandardFonts.Helvetica);
  const bold = await document.embedFont(lib.StandardFonts.HelveticaBold);
  const blue = lib.rgb(0.05, 0.3, 0.7);
  const first = document.addPage([612, 792]);
  const second = document.addPage([612, 792]);
  first.drawText(s.sampleTitle, { x: 72, y: 720, size: 20, font: bold });
  first.drawText(s.sampleLinkText, { x: 72, y: 680, size: 12, font, color: blue });
  first.drawText(s.sampleLine1, { x: 72, y: 650, size: 11, font });
  first.drawText(s.sampleLine2, { x: 72, y: 632, size: 11, font });
  first.drawText(s.sampleContents, { x: 72, y: 600, size: 12, font, color: blue });
  second.drawText(s.sampleAppendix, { x: 72, y: 720, size: 16, font: bold });
  second.drawText(s.sampleAppendixLine, { x: 72, y: 690, size: 11, font });
  const { context } = document;
  const link = (rect: number[], target: Record<string, PDFObject>) =>
    context.register(
      context.obj({
        Type: code`Annot`,
        Subtype: code`Link`,
        Rect: rect,
        Border: [0, 0, 0],
        ...target,
      }),
    );
  first.node.addAnnot(
    link([70, 676, 72 + font.widthOfTextAtSize(s.sampleLinkText, 12), 692], {
      A: context.obj({
        Type: code`Action`,
        S: code`URI`,
        URI: lib.PDFString.of(s.sampleDashboard),
      }),
    }),
  );
  first.node.addAnnot(
    link([70, 596, 72 + font.widthOfTextAtSize(s.sampleContents, 12), 612], {
      Dest: context.obj([second.ref, lib.PDFName.of(code`Fit`)]),
    }),
  );
  return document.save();
}
