import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';
import { crc32, readEntries, writeArchive, ZipFault, type OutEntry, type ZipEntry } from './zip';

/** Largest single XML part this tool will decompress: a guard against zip bombs. */
export const MAX_PART_BYTES = 128 * 1024 * 1024;

export type DocumentKind = 'word' | 'excel' | 'powerpoint';

type Inflate = (data: Uint8Array, opts: { out: Uint8Array }) => Uint8Array;
type Deflate = (data: Uint8Array, opts: { level: 6 }) => Uint8Array;
type Codec = { inflateSync: Inflate; deflateSync: Deflate };

function fault(error: unknown): never {
  if (error instanceof ZipFault) {
    if (error.code === 'notZip') throw new ToolError(s.notOffice, { detail: s.notOfficeDetail });
    if (error.code === 'encrypted') {
      throw new ToolError(s.oldOrProtected, { detail: s.oldOrProtectedDetail });
    }
    if (error.code === 'zip64' || error.code === 'tooLarge') throw new ToolError(s.tooLarge);
    throw new ToolError(s.damaged);
  }
  if (error instanceof RangeError) throw new ToolError(s.damaged);
  throw error;
}

/** OLE compound files: Office 97–2003 documents, and any Office file with a password. */
function isCompoundFile(bytes: Uint8Array): boolean {
  return bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
}

function openArchive(bytes: Uint8Array): { entries: ZipEntry[]; kind: DocumentKind } {
  if (isCompoundFile(bytes)) {
    throw new ToolError(s.oldOrProtected, { detail: s.oldOrProtectedDetail });
  }
  let entries: ZipEntry[];
  try {
    entries = readEntries(bytes);
  } catch (error) {
    fault(error);
  }
  const names = new Set(entries.map((e) => e.name));
  const kind: DocumentKind | null = !names.has(code`[Content_Types].xml`)
    ? null
    : entries.some((e) => e.name.startsWith('word/'))
      ? 'word'
      : entries.some((e) => e.name.startsWith('xl/'))
        ? 'excel'
        : entries.some((e) => e.name.startsWith('ppt/'))
          ? 'powerpoint'
          : null;
  if (!kind) throw new ToolError(s.notOoxml);
  return { entries, kind };
}

function readPart(codec: Codec, bytes: Uint8Array, entry: ZipEntry): string {
  if (entry.size > MAX_PART_BYTES) throw new ToolError(s.tooLarge);
  const raw = bytes.subarray(entry.dataStart, entry.dataStart + entry.compressedSize);
  let data: Uint8Array;
  try {
    if (entry.method === 0) data = raw;
    else if (entry.method === 8) data = codec.inflateSync(raw, { out: new Uint8Array(entry.size) });
    else throw new ToolError(s.unreadablePart(entry.name));
  } catch (error) {
    if (error instanceof ToolError) throw error;
    throw new ToolError(s.unreadablePart(entry.name));
  }
  if (data.length !== entry.size) throw new ToolError(s.unreadablePart(entry.name));
  return decodeXml(data, entry.name);
}

/** XML parts are UTF-8, or UTF-16 with a byte order mark. */
function decodeXml(data: Uint8Array, name: string): string {
  try {
    if (data[0] === 0xff && data[1] === 0xfe) {
      return new TextDecoder('utf-16le', { fatal: true }).decode(data.subarray(2));
    }
    if (data[0] === 0xfe && data[1] === 0xff) {
      return new TextDecoder('utf-16be', { fatal: true }).decode(data.subarray(2));
    }
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(data);
  } catch {
    throw new ToolError(s.unreadablePart(name));
  }
}

function encodeXml(xml: string): Uint8Array {
  // Written back as UTF-8 whatever it was read as, so the declaration must say so.
  return new TextEncoder().encode(xml.replace(/^(<\?xml[^>]*?encoding=")[^"]*(")/i, '$1UTF-8$2'));
}

// ---------------------------------------------------------------------------
// The rewrites. Office writes these parts in a fixed, simple form, so targeted
// patterns are enough; each one only removes or replaces what it names and
// leaves everything else in the part exactly as it was.

/** A child element (empty or with simple content) with the given local name, any prefix. */
function elementPattern(localNames: string[]): RegExp {
  const names = localNames.join('|');
  return new RegExp(`<((?:[\\w.-]+:)?(?:${names}))(?=[\\s/>])[^>]*?(?:/>|>[^<]*</\\1\\s*>)`, 'g');
}

const CORE_ALWAYS_REMOVED = [
  'creator',
  'lastModifiedBy',
  'revision',
  'description',
  'category',
  'contentStatus',
  'identifier',
  'version',
];
const CORE_TITLE = ['title', 'subject', 'keywords'];
const CORE_DATES = ['created', 'modified', 'lastPrinted'];
const APP_REMOVED = [
  code`Company`,
  code`Manager`,
  code`Template`,
  code`TotalTime`,
  code`HyperlinkBase`,
  code`Application`,
  code`AppVersion`,
];

export function cleanCore(xml: string, options: Options): string {
  const remove = [
    ...CORE_ALWAYS_REMOVED,
    ...(options.keepTitle ? [] : CORE_TITLE),
    ...(options.keepDates ? [] : CORE_DATES),
  ];
  return xml.replace(elementPattern(remove), '');
}

export function cleanApp(xml: string): string {
  return xml.replace(elementPattern(APP_REMOVED), '');
}

const EMPTY_CUSTOM =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"/>';

/** Gives each real name a stable stand-in, numbered in the order the names are met. */
export class Aliases {
  private readonly names = new Map<string, number>();

  number(name: string): number {
    let n = this.names.get(name);
    if (n === undefined) {
      n = this.names.size + 1;
      this.names.set(name, n);
    }
    return n;
  }

  name(real: string): string {
    return s.authorAlias(this.number(real));
  }

  initials(real: string): string {
    return s.authorInitials(this.number(real));
  }

  get size(): number {
    return this.names.size;
  }

  /** Names that are not already stand-ins written by this tool. */
  get realNames(): number {
    const standIns = new Set(
      Array.from({ length: this.names.size }, (_, i) => s.authorAlias(i + 1)),
    );
    return [...this.names.keys()].filter((name) => !standIns.has(name)).length;
  }
}

/**
 * Within each start tag that names a person in `nameAttr`, replaces the name and
 * any initials beside it with the stand-in for that person.
 */
function anonymiseTags(
  xml: string,
  nameAttr: string,
  initialsAttr: string | null,
  aliases: Aliases,
  alsoName: string[] = [],
): string {
  const tag = new RegExp(`<[^>]*?\\s${nameAttr}="([^"]*)"[^>]*>`, 'g');
  const namePattern = new RegExp(`(\\s${nameAttr}=")[^"]*(")`);
  const initialsPattern = initialsAttr ? new RegExp(`(\\s${initialsAttr}=")[^"]*(")`) : null;
  const alsoPatterns = alsoName.map((attr) => new RegExp(`(\\s${attr}=")[^"]*(")`));
  return xml.replace(tag, (whole: string, real: string) => {
    let out = whole.replace(
      namePattern,
      (_m, a: string, b: string) => `${a}${aliases.name(real)}${b}`,
    );
    if (initialsPattern) {
      out = out.replace(
        initialsPattern,
        (_m, a: string, b: string) => `${a}${aliases.initials(real)}${b}`,
      );
    }
    for (const pattern of alsoPatterns) {
      out = out.replace(pattern, (_m, a: string, b: string) => `${a}${aliases.name(real)}${b}`);
    }
    return out;
  });
}

const RSID_ATTRIBUTES = /\s+(w:rsid[A-Za-z]*="[^"]*")?/g;
const RSID_TABLE = /<w:rsids\s*\/>|<w:rsids\b[^>]*>[\s\S]*?<\/w:rsids>/g;
const ATTACHED_TEMPLATE = /<w:attachedTemplate\b[^>]*\/>/g;
const TEMPLATE_RELATIONSHIP = /<Relationship\b[^>]*Type="[^"]*\/attachedTemplate"[^>]*\/>/g;
const PRESENCE = /<w15:presenceInfo\b[^>]*\/>/g;
const WORD_DATES = /\s+((?:w:date|w16du:dateUtc|w16cex:dateUtc)="[^"]*")?/g;
const PERSON_IDS = /\s+((?:userId|providerId)="[^"]*")?/g;
const ALTERNATE_CONTENT_BLOCK = /<mc:AlternateContent\b[^>]*>[\s\S]*?<\/mc:AlternateContent>/g;
const ABS_PATH = /<x15ac:absPath\b[^>]*\/>/g;

function stripAttributes(text: string, pattern: RegExp): string {
  return text.replace(pattern, (whole, attr: string | undefined) => (attr ? '' : whole));
}

/** Applies `pattern` inside start tags only, so text that looks like an attribute is kept. */
function removeFromTags(xml: string, pattern: RegExp): string {
  return xml.replace(/<[^>]+>/g, (tag) => stripAttributes(tag, pattern));
}

export function cleanWordPart(name: string, xml: string, options: Options, aliases: Aliases) {
  let out = removeFromTags(xml, RSID_ATTRIBUTES);
  if (name === 'word/settings.xml') {
    out = out.replace(RSID_TABLE, '').replace(ATTACHED_TEMPLATE, '');
  }
  if (name === 'word/people.xml') out = out.replace(PRESENCE, '');
  if (options.anonymise) {
    out = anonymiseTags(out, 'w:author', 'w:initials', aliases);
    out = anonymiseTags(out, 'w15:author', null, aliases);
  }
  if (!options.keepDates) out = removeFromTags(out, WORD_DATES);
  return out;
}

export function cleanExcelPart(name: string, xml: string, options: Options, aliases: Aliases) {
  let out = xml;
  if (name === 'xl/workbook.xml') {
    out = out
      .replace(ALTERNATE_CONTENT_BLOCK, (block) => (block.includes('<x15ac:absPath') ? '' : block))
      .replace(ABS_PATH, '');
  }
  if (!options.anonymise) return out;
  if (/^xl\/comments[^/]*\.xml$/.test(name)) {
    out = out.replace(
      /(<author>)([^<]*)(<\/author>)/g,
      // A "tc=" author holds only the id that ties a note to its threaded comment; Excel needs it.
      (whole: string, a: string, real: string, b: string) =>
        real.startsWith('tc=') ? whole : `${a}${aliases.name(real)}${b}`,
    );
  }
  if (name === 'xl/revisions/userNames.xml') out = anonymiseTags(out, 'name', null, aliases);
  if (name.startsWith('xl/persons/')) {
    out = stripAttributes(anonymiseTags(out, 'displayName', null, aliases), PERSON_IDS);
  }
  if (name === 'xl/workbook.xml' || name.startsWith('xl/revisions/')) {
    out = anonymiseTags(out, 'userName', null, aliases);
  }
  return out;
}

export function cleanPowerPointPart(
  name: string,
  xml: string,
  options: Options,
  aliases: Aliases,
): string {
  if (!options.anonymise) return xml;
  if (name === 'ppt/commentAuthors.xml') {
    return anonymiseTags(xml, 'name', 'initials', aliases);
  }
  if (name === 'ppt/authors.xml') {
    // Modern comments identify an author by userId and providerId too; "None" marks a local user.
    return anonymiseTags(xml, 'name', 'initials', aliases, ['userId']).replace(
      /(\sproviderId=")[^"]*(")/g,
      '$1None$2',
    );
  }
  return xml;
}

/** Which parts this tool rewrites; every other entry is copied unchanged. */
function rewriter(
  kind: DocumentKind,
  options: Options,
  aliases: Aliases,
): (name: string, xml: string) => string | null {
  return (name, xml) => {
    if (name === 'docProps/core.xml') return cleanCore(xml, options);
    if (name === 'docProps/app.xml') return cleanApp(xml);
    if (name === 'docProps/custom.xml') return EMPTY_CUSTOM;
    if (kind === 'word') {
      if (name === 'word/_rels/settings.xml.rels') return xml.replace(TEMPLATE_RELATIONSHIP, '');
      if (/^word\/[^/]+\.xml$/.test(name)) return cleanWordPart(name, xml, options, aliases);
    }
    if (kind === 'excel' && /^xl\/.+\.xml$/.test(name)) {
      return cleanExcelPart(name, xml, options, aliases);
    }
    if (kind === 'powerpoint' && /^ppt\/[^/]+\.xml$/.test(name)) {
      return cleanPowerPointPart(name, xml, options, aliases);
    }
    return null;
  };
}

/** Parts that may hold metadata. Excel's sheets are left alone: they hold none. */
function mayRewrite(kind: DocumentKind, name: string): boolean {
  if (name.startsWith('docProps/')) return /^docProps\/(core|app|custom)\.xml$/.test(name);
  if (kind === 'word') return /^word\/([^/]+\.xml|_rels\/settings\.xml\.rels)$/.test(name);
  if (kind === 'excel') {
    return (
      name === 'xl/workbook.xml' ||
      /^xl\/comments[^/]*\.xml$/.test(name) ||
      /^xl\/(persons|revisions)\/[^/]+\.xml$/.test(name)
    );
  }
  return name === 'ppt/commentAuthors.xml' || name === 'ppt/authors.xml';
}

async function loadCodec(): Promise<Codec> {
  const { inflateSync, deflateSync } = await import('fflate');
  return { inflateSync, deflateSync };
}

/** Returns the document with its metadata removed. Untouched entries keep their exact bytes. */
export async function cleanDocument(bytes: Uint8Array, options: Options): Promise<Uint8Array> {
  const { entries, kind } = openArchive(bytes);
  const codec = await loadCodec();
  const aliases = new Aliases();
  const rewrite = rewriter(kind, options, aliases);
  const items: OutEntry[] = entries.map((entry) => {
    if (!mayRewrite(kind, entry.name)) return { entry };
    const xml = readPart(codec, bytes, entry);
    const cleaned = rewrite(entry.name, xml);
    if (cleaned === null || cleaned === xml) return { entry };
    const data = encodeXml(cleaned);
    return {
      entry,
      replaced: {
        compressed: codec.deflateSync(data, { level: 6 }),
        crc: crc32(data),
        size: data.length,
      },
    };
  });
  try {
    return writeArchive(bytes, items, { clearTimes: !options.keepDates });
  } catch (error) {
    fault(error);
  }
}

// ---------------------------------------------------------------------------
// Reading what is there, to show next to each file before it is cleaned.

function firstText(xml: string, localName: string): string | null {
  const match = new RegExp(`<(?:[\\w.-]+:)?${localName}(?=[\\s>])[^>]*>([^<]*)<`).exec(xml);
  const text = match?.[1]?.trim();
  return text ? unescapeXml(text) : null;
}

function unescapeXml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => safeChar(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => safeChar(Number(dec)))
    .replace(/&amp;/g, '&');
}

function safeChar(cp: number): string {
  return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
}

export type FoundMetadata = {
  author: string | null;
  lastModifiedBy: string | null;
  company: string | null;
  manager: string | null;
  revision: string | null;
  template: string | null;
  comments: boolean;
  reviewers: number;
  customProperties: boolean;
  folderPath: boolean;
};

/** Lists the identifying metadata a document holds. */
export async function findMetadata(bytes: Uint8Array): Promise<FoundMetadata> {
  const { entries, kind } = openArchive(bytes);
  const codec = await loadCodec();
  const part = (name: string) => {
    const entry = entries.find((e) => e.name === name);
    return entry ? readPart(codec, bytes, entry) : '';
  };
  const core = part('docProps/core.xml');
  const app = part('docProps/app.xml');
  const custom = part('docProps/custom.xml');

  // Count the distinct people named on comments and changes by running the anonymiser.
  const aliases = new Aliases();
  const options: Options = { anonymise: true, keepTitle: true, keepDates: true };
  for (const entry of entries) {
    if (entry.name.startsWith('docProps/') || !mayRewrite(kind, entry.name)) continue;
    const xml = readPart(codec, bytes, entry);
    if (kind === 'word') cleanWordPart(entry.name, xml, options, aliases);
    if (kind === 'excel') cleanExcelPart(entry.name, xml, options, aliases);
    if (kind === 'powerpoint') cleanPowerPointPart(entry.name, xml, options, aliases);
  }

  return {
    author: firstText(core, 'creator'),
    lastModifiedBy: firstText(core, 'lastModifiedBy'),
    revision: firstText(core, 'revision'),
    company: firstText(app, code`Company`),
    manager: firstText(app, code`Manager`),
    template: kind === 'word' ? firstText(app, code`Template`) : null,
    comments: firstText(core, 'description') !== null,
    reviewers: aliases.realNames,
    customProperties: /<(?:[\w.-]+:)?property\b/.test(custom),
    folderPath: kind === 'excel' && /<x15ac:absPath\b/.test(part('xl/workbook.xml')),
  };
}

/** One line for the file list. */
export function describeMetadata(found: FoundMetadata): string {
  const items: string[] = [];
  if (found.author) items.push(s.itemAuthor(found.author));
  if (found.lastModifiedBy && found.lastModifiedBy !== found.author) {
    items.push(s.itemLastSaved(found.lastModifiedBy));
  }
  if (found.company) items.push(s.itemCompany(found.company));
  if (found.manager) items.push(s.itemManager(found.manager));
  if (found.revision) items.push(s.itemRevision(found.revision));
  if (found.template && !/^normal\.dotm?$/i.test(found.template)) {
    items.push(s.itemTemplate(found.template));
  }
  if (found.comments) items.push(s.itemComments);
  if (found.reviewers > 0) items.push(s.itemReviewers(found.reviewers));
  if (found.customProperties) items.push(s.itemCustom);
  if (found.folderPath) items.push(s.itemPath);
  return items.length > 0 ? s.found(items.join(s.listJoin)) : s.nothingFound;
}
