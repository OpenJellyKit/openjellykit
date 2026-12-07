import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { convertBody, escapeHtml, StyleSheet, type ConvertStats } from './convert';
import { attribute, elementsOf, find, parsePart, plainText, type OdfPart } from './odf-xml';
import { s } from './strings';

/** Most entries allowed in an .odt zip archive. */
export const MAX_ENTRIES = 20_000;
/** The largest uncompressed XML part read: beyond it the page would struggle to show the result. */
export const MAX_PART_BYTES = 48 * 1024 * 1024;
/** Most bytes extracted across all wanted XML parts combined. */
export const MAX_TOTAL_BYTES = 64 * 1024 * 1024;

const TEXT_TYPES = new Set([
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.text-template',
  'application/vnd.oasis.opendocument.text-master',
]);

const OTHER_TYPES: Record<string, string> = {
  'application/vnd.oasis.opendocument.spreadsheet': s.kindSpreadsheet,
  'application/vnd.oasis.opendocument.presentation': s.kindPresentation,
  'application/vnd.oasis.opendocument.graphics': s.kindDrawing,
  'application/vnd.oasis.opendocument.formula': s.kindFormula,
  'application/vnd.oasis.opendocument.chart': s.kindChart,
  'application/vnd.oasis.opendocument.database': s.kindDatabase,
};

export type OdtMeta = {
  title: string | null;
  subject: string | null;
  author: string | null;
  created: string | null;
  modified: string | null;
  generator: string | null;
  pages: number | null;
  words: number | null;
};

export type OdtDocument = {
  html: string;
  text: string;
  meta: OdtMeta;
  stats: ConvertStats;
  /** Words counted in the converted text. */
  words: number;
  characters: number;
};

const MANIFEST = code`META-INF/manifest.xml`;
const WANTED = ['mimetype', 'content.xml', 'styles.xml', 'meta.xml', MANIFEST];

/** Reads an .odt package: its text with structure (as HTML and as plain text) and its metadata. */
export async function readOdt(bytes: Uint8Array): Promise<OdtDocument> {
  if (bytes.length === 0) throw new ToolError(s.emptyFile);
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new ToolError(s.notZip);
  const { unzipSync } = await import('fflate');
  let files: Record<string, Uint8Array>;
  let entries = 0;
  let total = 0;
  const seen = new Set<string>();
  try {
    files = unzipSync(bytes, {
      filter: (file) => {
        entries += 1;
        if (entries > MAX_ENTRIES) throw new ToolError(s.damaged);
        if (!WANTED.includes(file.name) || seen.has(file.name)) return false;
        // A STORED entry in fflate slices by compressed `size`, ignoring `originalSize`.
        const size = Math.max(file.originalSize, file.size);
        if (size > MAX_PART_BYTES) throw new ToolError(s.partTooLarge);
        total += size;
        if (total > MAX_TOTAL_BYTES) throw new ToolError(s.partTooLarge);
        seen.add(file.name);
        return true;
      },
    });
  } catch (error) {
    if (error instanceof ToolError) throw error;
    throw new ToolError(s.damaged);
  }

  const utf8 = new TextDecoder();
  const mimetype = files.mimetype ? utf8.decode(files.mimetype).trim() : null;
  if (mimetype && !TEXT_TYPES.has(mimetype)) {
    const other = OTHER_TYPES[mimetype];
    throw new ToolError(other ? s.otherKind(other) : s.notOdf);
  }
  const manifest = files[MANIFEST];
  if (manifest && /encryption-data/.test(utf8.decode(manifest))) {
    throw new ToolError(s.encrypted);
  }
  const content = files['content.xml'];
  if (!content) throw new ToolError(mimetype ? s.noContent : s.notOdf);

  const contentPart = parsePart(utf8.decode(content), code`content.xml`);
  const styles = new StyleSheet();
  const stylesXml = files['styles.xml'];
  if (stylesXml) {
    try {
      const stylesPart = parsePart(utf8.decode(stylesXml), code`styles.xml`);
      styles.add(stylesPart, child(stylesPart, stylesPart.root, 'office:styles'));
      styles.add(stylesPart, child(stylesPart, stylesPart.root, 'office:automatic-styles'));
    } catch {
      // Styles only add emphasis; a damaged styles.xml still leaves the text readable.
    }
  }
  styles.add(contentPart, child(contentPart, contentPart.root, 'office:automatic-styles'));

  const body = find(contentPart, contentPart.root, 'office:text');
  if (!body) {
    const kind = find(contentPart, contentPart.root, 'office:spreadsheet')
      ? s.kindSpreadsheet
      : find(contentPart, contentPart.root, 'office:presentation')
        ? s.kindPresentation
        : null;
    throw new ToolError(kind ? s.otherKind(kind) : s.noContent);
  }

  const converted = convertBody(contentPart, body, styles);
  const words = converted.text.match(/[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
  const characters = Array.from(converted.text.replace(/\s/g, '')).length;
  return {
    html: converted.html,
    text: converted.text,
    stats: converted.stats,
    meta: files['meta.xml'] ? readMeta(utf8.decode(files['meta.xml'])) : emptyMeta(),
    words,
    characters,
  };
}

function child(part: OdfPart, element: XmlElementLike, name: string) {
  return elementsOf(element).find((item) => part.name(item.name) === name) ?? null;
}

type XmlElementLike = Parameters<typeof elementsOf>[0];

function emptyMeta(): OdtMeta {
  return {
    title: null,
    subject: null,
    author: null,
    created: null,
    modified: null,
    generator: null,
    pages: null,
    words: null,
  };
}

export function readMeta(xml: string): OdtMeta {
  const meta = emptyMeta();
  let part: OdfPart;
  try {
    part = parsePart(xml, code`meta.xml`);
  } catch {
    return meta;
  }
  const holder = find(part, part.root, 'office:meta');
  if (!holder) return meta;
  const text = (name: string) => {
    const element = child(part, holder, name);
    const value = element ? plainText(element).trim() : '';
    return value || null;
  };
  meta.title = text('dc:title');
  meta.subject = text('dc:subject');
  meta.author = text('dc:creator') ?? text('meta:initial-creator');
  meta.created = text('meta:creation-date');
  meta.modified = text('dc:date');
  meta.generator = text('meta:generator');
  const statistics = child(part, holder, 'meta:document-statistic');
  if (statistics) {
    const count = (name: string) => {
      const value = Number(attribute(part, statistics, name) ?? '');
      return Number.isFinite(value) && value >= 0 ? value : null;
    };
    meta.pages = count('meta:page-count');
    meta.words = count('meta:word-count');
  }
  return meta;
}

/** "2024-05-01T09:30:12.345" -> "2024-05-01 09:30". Shown as written: ODF dates carry no zone. */
export function formatOdfDate(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/.exec(value);
  if (!match) return value;
  return match[2] ? code`${match[1] ?? ''} ${match[2]}` : (match[1] ?? value);
}

export function odtReadout(document: OdtDocument): Readout {
  const { meta, stats } = document;
  const rows: ReadoutRow[] = [];
  const add = (label: string, value: string | null) => {
    if (value) rows.push({ label, value });
  };
  add(s.title, meta.title);
  add(s.subject, meta.subject);
  add(s.author, meta.author);
  add(s.created, meta.created ? formatOdfDate(meta.created) : null);
  add(s.modified, meta.modified ? formatOdfDate(meta.modified) : null);
  add(s.generator, meta.generator);
  add(s.pages, meta.pages === null ? null : formatNumber(meta.pages, 0));

  const counts: ReadoutRow[] = [
    { label: s.words, value: formatNumber(document.words, 0), mono: true },
    { label: s.characters, value: formatNumber(document.characters, 0), mono: true },
    { label: s.paragraphs, value: formatNumber(stats.paragraphs, 0), mono: true },
    { label: s.headings, value: formatNumber(stats.headings, 0), mono: true },
  ];
  const optional: [string, number][] = [
    [s.lists, stats.lists],
    [s.tables, stats.tables],
    [s.images, stats.images],
    [s.notes, stats.notes],
    [s.links, stats.links],
    [s.comments, stats.comments],
  ];
  for (const [label, value] of optional) {
    if (value > 0) counts.push({ label, value: formatNumber(value, 0), mono: true });
  }

  const sections: ReadoutSection[] = [];
  if (rows.length > 0) sections.push({ kind: 'rows', title: s.properties, rows });
  sections.push({ kind: 'rows', title: s.contents, rows: counts });
  if (stats.images > 0) sections.push({ kind: 'note', tone: 'info', text: s.imagesNote });
  if (stats.comments > 0) sections.push({ kind: 'note', tone: 'info', text: s.commentsNote });
  if (stats.truncated) sections.push({ kind: 'note', tone: 'warn', text: s.truncatedNote });
  return { sections };
}

/** A standalone HTML file of the converted document, for download. */
export function htmlFile(document: OdtDocument, fallbackTitle: string): string {
  const title = escapeHtml(document.meta.title ?? fallbackTitle);
  return code`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem}table{border-collapse:collapse}td{border:1px solid #999;padding:.25rem .5rem;vertical-align:top}</style>
</head>
<body>
${document.html}
</body>
</html>
`;
}

/** The file name without its extension, for naming downloads. */
export function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, '') || name;
}
