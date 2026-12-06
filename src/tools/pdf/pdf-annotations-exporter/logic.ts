import { looksLikeFormula } from '@/engines/csv';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import { openPdf } from '@/lib/vendor/pdfjs';
import type { Options } from './options';
import { s } from './strings';

export type Annotation = {
  /** pdf.js's id for the annotation ("12R"), used to attach replies. */
  id: string | null;
  page: number;
  /** The PDF subtype: Highlight, Text, FreeText… */
  subtype: string;
  author: string | null;
  /** Normalised date, or the file's own text when it cannot be read as a PDF date. */
  date: string | null;
  /** The text under a highlight, underline or strikethrough. */
  highlighted: string | null;
  comment: string | null;
  /** The id of the annotation this one replies to. */
  replyTo: string | null;
  /** Top edge and left edge in page space, for reading order. */
  top: number;
  left: number;
};

/** Marks that cover text: pdf.js reports the text beneath them. */
const TEXT_MARKUP = new Set(['Highlight', 'Underline', 'StrikeOut', 'Squiggly']);
/** Annotations that exist to carry words: kept even when empty of a comment. */
const NOTES = new Set(['Text', 'FreeText', 'Caret']);
/** Drawn marks: kept only when someone wrote a comment on them. */
const SHAPES = new Set([
  'Square',
  'Circle',
  'Line',
  'Polygon',
  'PolyLine',
  'Ink',
  'Stamp',
  'FileAttachment',
  'Redact',
  'Sound',
]);

const TYPE_LABELS: Record<string, string> = {
  Highlight: s.highlight,
  Underline: s.underline,
  StrikeOut: s.strikeOut,
  Squiggly: s.squiggly,
  Text: s.note,
  FreeText: s.textBox,
  Caret: s.caret,
  Square: s.rectangle,
  Circle: s.ellipse,
  Line: s.line,
  Polygon: s.polygon,
  PolyLine: s.polyline,
  Ink: s.drawing,
  Stamp: s.stamp,
  FileAttachment: s.attachment,
  Redact: s.redaction,
  Sound: s.sound,
};

/** What a person calls the annotation. */
export function typeLabel(annotation: Pick<Annotation, 'subtype' | 'replyTo'>): string {
  if (annotation.replyTo !== null) return s.reply;
  return Object.hasOwn(TYPE_LABELS, annotation.subtype)
    ? (TYPE_LABELS[annotation.subtype] ?? annotation.subtype)
    : annotation.subtype;
}

const PDF_DATE =
  /^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(?:(Z)|([+-])(\d{2})'?(\d{2})?'?)?/;

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * A PDF date ("D:20240115103000+01'00'") as "2024-01-15 10:30 +01:00". Parts
 * the file leaves out are left out; a time zone of Z is written UTC. Text that
 * is not a PDF date comes back trimmed, as the file gave it.
 */
export function formatPdfDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim().slice(0, 64);
  if (text === '') return null;
  const match = PDF_DATE.exec(text);
  if (!match) return text;
  const [, year, month, day, hour, minute, , zulu, sign, zoneHours, zoneMinutes] = match;
  const parts = [Number(month ?? 1), Number(day ?? 1), Number(hour ?? 0), Number(minute ?? 0)];
  const [m = 1, d = 1, h = 0, min = 0] = parts;
  if (m < 1 || m > 12 || d < 1 || d > 31 || h > 23 || min > 59) return text;
  let out = String(year);
  if (month) out += `-${month}`;
  if (month && day) out += `-${day}`;
  if (month && day && hour) out += ` ${hour}:${minute ?? '00'}`;
  if (month && day && hour) {
    if (zulu) out += code` UTC`;
    else if (sign) out += ` ${sign}${pad(Number(zoneHours))}:${pad(Number(zoneMinutes ?? 0))}`;
  }
  return out;
}

function textOf(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null) {
    const str = (value as { str?: unknown }).str;
    if (typeof str === 'string') return str;
  }
  return null;
}

/** A comment's text: line ends unified, trailing spaces and blank edges trimmed. */
export function cleanComment(value: unknown): string | null {
  const text = textOf(value);
  if (text === null) return null;
  const clean = text
    .replace(/\r\n?/g, '\n')
    // Old writers leave stray control characters in comments.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return clean === '' ? null : clean;
}

/** Highlighted text reads as one passage: words split at a line end are joined, spacing collapsed. */
export function cleanHighlighted(value: unknown): string | null {
  const text = textOf(value);
  if (text === null) return null;
  const clean = text
    .replace(/(\p{L})-\s*\n\s*(?=\p{Ll})/gu, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return clean === '' ? null : clean;
}

function numberAt(list: unknown, index: number): number {
  if (!list || typeof list !== 'object' || !('length' in list)) return 0;
  const value = (list as ArrayLike<unknown>)[index];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * One pdf.js annotation record (`page.getAnnotations()`) as an export entry,
 * or null for what is not a comment: links, form fields, popups (which only
 * show their parent's text), grouped replies and shapes nobody commented on.
 */
export function toAnnotation(raw: unknown, page: number): Annotation | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  const subtype = typeof record.subtype === 'string' ? record.subtype : '';
  if (!TEXT_MARKUP.has(subtype) && !NOTES.has(subtype) && !SHAPES.has(subtype)) return null;
  // A grouped annotation is part of its parent, not a separate comment.
  if (typeof record.inReplyTo === 'string' && record.replyType === 'Group') return null;
  const comment = cleanComment(record.contentsObj ?? record.contents);
  const highlighted = TEXT_MARKUP.has(subtype) ? cleanHighlighted(record.overlaidText) : null;
  if (SHAPES.has(subtype) && comment === null) return null;
  const rect = record.rect;
  const author = cleanHighlighted(record.titleObj ?? record.title);
  return {
    id: typeof record.id === 'string' ? record.id : null,
    page,
    subtype,
    author,
    date: formatPdfDate(record.modificationDate) ?? formatPdfDate(record.creationDate),
    highlighted,
    comment,
    replyTo: typeof record.inReplyTo === 'string' ? record.inReplyTo : null,
    top: Math.max(numberAt(rect, 1), numberAt(rect, 3)),
    left: Math.min(numberAt(rect, 0), numberAt(rect, 2)),
  };
}

/** Marks whose tops are this close (in points) share a line and go left to right. */
const SAME_LINE = 2;

function readingOrder(list: readonly Annotation[]): Annotation[] {
  const sorted = [...list].sort((a, b) => a.page - b.page || b.top - a.top || a.left - b.left);
  const out: Annotation[] = [];
  let line: Annotation[] = [];
  const flush = () => {
    out.push(...line.sort((a, b) => a.left - b.left));
    line = [];
  };
  for (const item of sorted) {
    const first = line[0];
    if (first && (first.page !== item.page || first.top - item.top > SAME_LINE)) flush();
    line.push(item);
  }
  flush();
  return out;
}

/**
 * Reading order: by page, then top to bottom and left to right (marks on the
 * same line, within 2 points, go left to right). Each reply follows the
 * annotation it answers, in the order they were written.
 */
export function orderAnnotations(list: readonly Annotation[]): Annotation[] {
  const ids = new Set(list.map((item) => item.id).filter((id) => id !== null));
  const replies = new Map<string, Annotation[]>();
  const roots: Annotation[] = [];
  for (const item of list) {
    if (item.replyTo !== null && ids.has(item.replyTo) && item.replyTo !== item.id) {
      const thread = replies.get(item.replyTo) ?? [];
      thread.push(item);
      replies.set(item.replyTo, thread);
    } else {
      roots.push(item);
    }
  }
  const out: Annotation[] = [];
  const seen = new Set<Annotation>();
  const visit = (item: Annotation) => {
    // A reply loop in a damaged file must not run forever.
    if (seen.has(item)) return;
    seen.add(item);
    out.push(item);
    if (item.id === null) return;
    for (const reply of replies.get(item.id) ?? []) visit(reply);
  };
  for (const item of readingOrder(roots)) visit(item);
  return out;
}

export function annotationsOnPage(raw: unknown, page: number): Annotation[] {
  if (!Array.isArray(raw)) return [];
  const out: Annotation[] = [];
  for (const item of raw) {
    const annotation = toAnnotation(item, page);
    if (annotation) out.push(annotation);
  }
  return out;
}

/** Characters that start Markdown syntax anywhere in a line. */
const MARKDOWN_SPECIAL = /([\\`*_[\]<>#|~])/g;
/** List markers at the start of a line. */
const BULLET_START = /^(\s*)([-+])(?=\s|$)/;
const NUMBER_START = /^(\s*\d+)([.)])(?=\s|$)/;
/** A line of only dashes or equals signs underlines the line above it as a heading. */
const SETEXT_LINE = /^(\s*)(-+|=+)(\s*)$/;

export function escapeMarkdown(text: string): string {
  return text
    .replace(MARKDOWN_SPECIAL, '\\$1')
    .replace(BULLET_START, '$1\\$2')
    .replace(NUMBER_START, '$1\\$2')
    .replace(SETEXT_LINE, '$1\\$2$3');
}

/** How deep in a reply thread each entry sits, 0 for an annotation that replies to nothing. */
function depths(list: readonly Annotation[]): number[] {
  const depthOf = new Map<string, number>();
  return list.map((item) => {
    const depth = item.replyTo !== null ? (depthOf.get(item.replyTo) ?? -1) + 1 : 0;
    if (item.id !== null) depthOf.set(item.id, depth);
    return depth;
  });
}

export function toMarkdown(fileName: string, list: readonly Annotation[]): string {
  const pages = new Set(list.map((item) => item.page)).size;
  const lines = [
    code`# ${escapeMarkdown(s.heading(fileName))}`,
    '',
    s.summaryLine(list.length, pages),
  ];
  let page = 0;
  const levels = depths(list);
  list.forEach((item, index) => {
    if (item.page !== page) {
      page = item.page;
      lines.push('', code`## ${s.pageHeading(page)}`, '');
    }
    const indent = '  '.repeat(levels[index] ?? 0);
    const body = `${indent}  `;
    const meta = [item.author ? s.byline(escapeMarkdown(item.author)) : null, item.date]
      .filter((part) => part !== null)
      .join(code`, `);
    lines.push(code`${indent}- **${typeLabel(item)}**${meta ? ` ${meta}` : ''}`);
    if (item.highlighted) {
      lines.push(code`${body}> ${escapeMarkdown(item.highlighted)}`);
    }
    if (item.comment) {
      if (item.highlighted) lines.push('');
      for (const line of item.comment.split('\n')) {
        lines.push(line === '' ? '' : `${body}${escapeMarkdown(line)}`);
      }
    }
  });
  return `${lines.join('\n')}\n`;
}

function csvCell(value: string): string {
  // A leading quote stops a spreadsheet from running a comment as a formula.
  const safe = looksLikeFormula(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** RFC 4180 CSV with a byte order mark, so spreadsheet programs read it as UTF-8. */
export function toCsv(list: readonly Annotation[]): string {
  const rows = [[s.csvPage, s.csvType, s.csvAuthor, s.csvDate, s.csvHighlighted, s.csvComment]];
  for (const item of list) {
    rows.push([
      String(item.page),
      typeLabel(item),
      item.author ?? '',
      item.date ?? '',
      item.highlighted ?? '',
      (item.comment ?? '').replace(/\n/g, '\r\n'),
    ]);
  }
  return `﻿${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export type Export = { name: string; text: string; mime: string; count: number };

export function exportAnnotations(
  fileName: string,
  list: readonly Annotation[],
  options: Options,
): Export {
  if (list.length === 0) {
    throw new ToolError(s.noAnnotations(fileName), { detail: s.noAnnotationsDetail });
  }
  const stem = `${baseName(fileName)}-${s.suffix}`;
  return options.format === 'csv'
    ? { name: `${stem}.csv`, text: toCsv(list), mime: 'text/csv', count: list.length }
    : {
        name: `${stem}.md`,
        text: toMarkdown(fileName, list),
        mime: 'text/markdown',
        count: list.length,
      };
}

/**
 * Every comment-like annotation in the PDF, in reading order. pdf.js (loaded
 * on first use) parses the file in its own worker and finds the text under
 * each highlight. Password-protected files are refused by the loader.
 */
export async function readAnnotations(
  data: Uint8Array | ArrayBuffer,
  hooks: { signal?: AbortSignal; onPage?: (page: number, total: number) => void } = {},
): Promise<Annotation[]> {
  const pdf = await openPdf(data);
  try {
    const found: Annotation[] = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      hooks.signal?.throwIfAborted();
      hooks.onPage?.(number, pdf.numPages);
      const page = await pdf.getPage(number);
      // "any" includes comments marked hidden: they are still part of the review.
      found.push(...annotationsOnPage(await page.getAnnotations({ intent: 'any' }), number));
      page.cleanup();
    }
    hooks.signal?.throwIfAborted();
    return orderAnnotations(found);
  } finally {
    await pdf.loadingTask.destroy();
  }
}
