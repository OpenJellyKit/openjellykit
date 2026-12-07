import { ToolError } from '@/lib/errors';
import { extensionOf } from '@/lib/files';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

/**
 * A Word document is a zip of XML parts and media. Real ones, pictures and all,
 * stay far below these figures; a file past them is refused before it is read.
 */
export const MAX_ENTRIES = 4000;
export const MAX_UNPACKED_BYTES = 250 * 1024 * 1024;
/** The main text part. Past this, laying it out would hold the tab for minutes. */
export const MAX_DOCUMENT_XML_BYTES = 25 * 1024 * 1024;

/** Compressed input fed to the inflater at a time: bounds what one step can produce. */
const INFLATE_STEP = 16 * 1024;

export type ZipEntry = {
  name: string;
  method: number;
  encrypted: boolean;
  compressedSize: number;
  size: number;
  localOffset: number;
};

export type UnpackedDocx = {
  /** The same parts, repacked without compression and with honest sizes. */
  bytes: Uint8Array;
  parts: number;
  pictures: number;
  unpackedBytes: number;
};

const textDecoder = new TextDecoder();

function u16(bytes: Uint8Array, at: number): number {
  return (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
}

function u32(bytes: Uint8Array, at: number): number {
  return (u16(bytes, at) + u16(bytes, at + 2) * 0x10000) >>> 0;
}

function u64(bytes: Uint8Array, at: number): number {
  // Sizes past 2^53 are not real documents; the caps refuse them either way.
  return u32(bytes, at) + u32(bytes, at + 4) * 0x1_0000_0000;
}

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const EMPTY_ZIP = [0x50, 0x4b, 0x05, 0x06];
const RTF = [0x7b, 0x5c, 0x72, 0x74, 0x66]; // {\rtf

/**
 * Refuses, by its first bytes, what cannot be a .docx: an empty file, the old
 * binary .doc (and the password-protected .docx Word saves in the same
 * container), RTF, and anything that is not a zip.
 */
export function sniff(bytes: Uint8Array, name: string): void {
  if (bytes.length === 0) throw new ToolError(s.empty(name));
  if (startsWith(bytes, OLE)) {
    throw new ToolError(
      extensionOf(name) === 'doc' ? s.legacyDoc(name) : s.protectedOrLegacy(name),
    );
  }
  if (startsWith(bytes, RTF)) throw new ToolError(s.rtf(name));
  if (startsWith(bytes, EMPTY_ZIP)) throw new ToolError(s.notADocx(name));
  if (!startsWith(bytes, ZIP)) throw new ToolError(s.notADocx(name));
}

/** Finds the end-of-central-directory record, scanning back over a trailing comment. */
function findEnd(bytes: Uint8Array): number {
  const last = bytes.length - 22;
  const first = Math.max(0, last - 0xffff);
  for (let at = last; at >= first; at -= 1) {
    if (u32(bytes, at) === 0x06054b50) return at;
  }
  return -1;
}

/**
 * Lists the entries of a zip from its central directory, without unpacking
 * anything, refusing too many entries or a declared total over the cap.
 */
export function listEntries(bytes: Uint8Array, name: string): ZipEntry[] {
  const end = findEnd(bytes);
  if (end < 0) throw new ToolError(s.truncated(name));
  let count = u16(bytes, end + 10);
  let offset = u32(bytes, end + 16);
  const locator = end - 20;
  if (locator >= 0 && u32(bytes, locator) === 0x07064b50) {
    const record = u64(bytes, locator + 8);
    if (record + 56 > bytes.length || u32(bytes, record) !== 0x06064b50) {
      throw new ToolError(s.damaged(name));
    }
    count = u64(bytes, record + 32);
    offset = u64(bytes, record + 48);
  }
  if (count > MAX_ENTRIES) throw new ToolError(s.tooManyParts(name, MAX_ENTRIES));
  if (count === 0) throw new ToolError(s.notADocx(name));

  const entries: ZipEntry[] = [];
  let at = offset;
  let declared = 0;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > bytes.length) throw new ToolError(s.truncated(name));
    if (u32(bytes, at) !== 0x02014b50) throw new ToolError(s.damaged(name));
    const flags = u16(bytes, at + 8);
    const method = u16(bytes, at + 10);
    let compressedSize = u32(bytes, at + 20);
    let size = u32(bytes, at + 24);
    const nameLength = u16(bytes, at + 28);
    const extraLength = u16(bytes, at + 30);
    const commentLength = u16(bytes, at + 32);
    let localOffset = u32(bytes, at + 42);
    const nameStart = at + 46;
    const extraStart = nameStart + nameLength;
    const next = extraStart + extraLength + commentLength;
    if (next > bytes.length) throw new ToolError(s.truncated(name));
    const entryName = textDecoder.decode(bytes.subarray(nameStart, extraStart));

    // A ZIP64 extra field holds, in order, each value its 32-bit slot left at 0xffffffff.
    for (let field = extraStart; field + 4 <= extraStart + extraLength;) {
      const id = u16(bytes, field);
      const length = u16(bytes, field + 2);
      if (id === 0x0001) {
        let cursor = field + 4;
        if (size === 0xffffffff) {
          size = u64(bytes, cursor);
          cursor += 8;
        }
        if (compressedSize === 0xffffffff) {
          compressedSize = u64(bytes, cursor);
          cursor += 8;
        }
        if (localOffset === 0xffffffff) localOffset = u64(bytes, cursor);
      }
      field += 4 + length;
    }

    declared += size;
    if (declared > MAX_UNPACKED_BYTES) {
      throw new ToolError(s.unpacksTooLarge(name, MAX_UNPACKED_BYTES));
    }
    entries.push({
      name: entryName,
      method,
      encrypted: (flags & 1) === 1,
      compressedSize,
      size,
      localOffset,
    });
    at = next;
  }
  return entries;
}

/**
 * Unpacks one entry. The output may never exceed the size its header declares:
 * a header that understates it (the shape of a zip bomb) ends in an error after
 * at most one small step, not in an exhausted tab.
 */
async function inflateEntry(bytes: Uint8Array, entry: ZipEntry, name: string): Promise<Uint8Array> {
  if (entry.encrypted) throw new ToolError(s.encryptedEntries(name));
  const header = entry.localOffset;
  if (header + 30 > bytes.length) throw new ToolError(s.truncated(name));
  if (u32(bytes, header) !== 0x04034b50) throw new ToolError(s.damaged(name));
  const start = header + 30 + u16(bytes, header + 26) + u16(bytes, header + 28);
  const end = start + entry.compressedSize;
  if (end > bytes.length) throw new ToolError(s.truncated(name));
  const data = bytes.subarray(start, end);

  if (entry.method === 0) {
    if (data.length !== entry.size) throw new ToolError(s.damaged(name));
    return data.slice();
  }
  if (entry.method !== 8) throw new ToolError(s.unsupportedCompression(name));

  const { Inflate } = await import('fflate');
  const out = new Uint8Array(entry.size);
  let written = 0;
  let overflow = false;
  const inflater = new Inflate((chunk) => {
    if (written + chunk.length > out.length) {
      overflow = true;
      return;
    }
    out.set(chunk, written);
    written += chunk.length;
  });
  try {
    if (data.length === 0) inflater.push(data, true);
    for (let at = 0; at < data.length && !overflow; at += INFLATE_STEP) {
      const stop = Math.min(at + INFLATE_STEP, data.length);
      inflater.push(data.subarray(at, stop), stop === data.length);
    }
  } catch (cause) {
    throw new ToolError(s.damaged(name), { cause });
  }
  if (overflow) throw new ToolError(s.damaged(name));
  if (written !== entry.size) throw new ToolError(s.damaged(name));
  return out;
}

const WORD_MAIN =
  /wordprocessingml\.(?:document|template)\.main\+xml|ms-word\.(?:document|template)\.macroEnabled/i;

/** Says what an Office package is, from its content types, when it is not a Word document. */
function classify(contentTypes: string | undefined, name: string, mimetype?: string): void {
  if (contentTypes !== undefined && WORD_MAIN.test(contentTypes)) return;
  // An OpenDocument file names its kind in a first part called "mimetype".
  const openDocument = /^application\/vnd\.oasis\.opendocument\.(\w+)/.exec(mimetype ?? '')?.[1];
  if (openDocument === 'text') throw new ToolError(s.openDocumentText(name));
  if (openDocument === 'spreadsheet') throw new ToolError(s.spreadsheet(name));
  if (openDocument === 'presentation') throw new ToolError(s.presentation(name));
  if (contentTypes?.includes('spreadsheetml')) throw new ToolError(s.spreadsheet(name));
  if (contentTypes?.includes('presentationml')) throw new ToolError(s.presentation(name));
  throw new ToolError(s.notADocx(name));
}

/** Where the main text part is, by the package's own relationships, or Word's usual place. */
function mainPartName(files: Map<string, Uint8Array>): string {
  const rels = files.get('_rels/.rels');
  if (rels) {
    const match =
      /<(?:\w+:)?Relationship\b(?=[^>]*\bType\s*=\s*["'][^"']*\/officeDocument["'])[^>]*\bTarget\s*=\s*["']([^"']+)["']/i.exec(
        textDecoder.decode(rels),
      );
    if (match?.[1]) return match[1].replace(/^\/+/, '');
  }
  return 'word/document.xml';
}

/**
 * Checks, unpacks within the caps and repacks a .docx, ready to be read by the
 * renderer. Runs in a worker. `onProgress` gets the fraction done.
 */
export async function unpackDocx(
  input: Uint8Array,
  name: string,
  onProgress?: (fraction: number) => void,
): Promise<UnpackedDocx> {
  sniff(input, name);
  const entries = listEntries(input, name);
  const files = new Map<string, Uint8Array>();
  const totalCompressed = entries.reduce((sum, entry) => sum + entry.compressedSize, 0) || 1;
  let done = 0;
  let unpacked = 0;
  for (const entry of entries) {
    // A folder, or a name the repacker would read as the prototype of its list: no document part.
    if (entry.name.endsWith('/') || entry.name === '__proto__') continue;
    const data = await inflateEntry(input, entry, name);
    unpacked += data.length;
    if (unpacked > MAX_UNPACKED_BYTES) {
      throw new ToolError(s.unpacksTooLarge(name, MAX_UNPACKED_BYTES));
    }
    files.set(entry.name, data);
    done += entry.compressedSize;
    onProgress?.(done / totalCompressed);
  }

  const contentTypes = files.get(code`[Content_Types].xml`);
  const mimetype = files.get('mimetype');
  classify(
    contentTypes ? textDecoder.decode(contentTypes) : undefined,
    name,
    mimetype ? textDecoder.decode(mimetype.subarray(0, 100)) : undefined,
  );
  const main = files.get(mainPartName(files));
  if (!main) throw new ToolError(s.notADocx(name));
  if (main.length > MAX_DOCUMENT_XML_BYTES) {
    throw new ToolError(s.textTooLarge(name, MAX_DOCUMENT_XML_BYTES));
  }

  const { zipSync } = await import('fflate');
  const repacked = zipSync(Object.fromEntries(files), { level: 0 });
  return {
    bytes: repacked,
    parts: files.size,
    pictures: [...files.keys()].filter((part) => /^word\/media\//i.test(part)).length,
    unpackedBytes: unpacked,
  };
}

export type Relationship = { id: string; type: string; target: string; targetMode?: string };

export type FilteredRelationships = { kept: Relationship[]; remote: number; altChunks: number };

const HYPERLINK = /\/hyperlink$/i;
const ALT_CHUNK = /\/aFChunk$/i;
/** A target with a scheme ("https:", "file:", "\\server") points outside the package. */
const OUTSIDE = /^(?:[a-z][a-z0-9+.-]*:|[\\/]{2})/i;

/**
 * Keeps the relationships a part may use to reach other parts of the same file.
 * External ones (a linked picture, a remote template, a frame from a server) are
 * dropped so nothing can ask for them; hyperlinks stay, to be neutralised once
 * drawn. Embedded web pages ("alternative format chunks") are dropped too.
 */
export function filterRelationships(rels: readonly Relationship[]): FilteredRelationships {
  const kept: Relationship[] = [];
  let remote = 0;
  let altChunks = 0;
  for (const rel of rels) {
    const external = rel.targetMode?.toLowerCase() === 'external' || OUTSIDE.test(rel.target);
    if (HYPERLINK.test(rel.type)) {
      kept.push(rel);
    } else if (ALT_CHUNK.test(rel.type)) {
      altChunks += 1;
    } else if (external) {
      remote += 1;
    } else {
      kept.push(rel);
    }
  }
  return { kept, remote, altChunks };
}

export type LinkVerdict = { kind: 'web' | 'mail'; href: string } | { kind: 'anchor' | 'blocked' };

/**
 * What a hyperlink in the document may become: a web or email address the
 * person can choose to open, a jump within the document, or nothing.
 */
export function judgeLink(raw: string): LinkVerdict {
  // Browsers ignore tabs and line breaks inside a URL, and controls and spaces around it.
  const value = raw.replace(/[\t\n\r]/g, '').replace(/^[\u0000- ]+|[\u0000- ]+$/g, '');
  if (value.startsWith('#')) return value.length > 1 ? { kind: 'anchor' } : { kind: 'blocked' };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { kind: 'blocked' };
  }
  if (url.protocol === 'http:' || url.protocol === 'https:') {
    return url.hostname ? { kind: 'web', href: url.href } : { kind: 'blocked' };
  }
  if (url.protocol === 'mailto:') return { kind: 'mail', href: url.href };
  return { kind: 'blocked' };
}

/** Decodes CSS escapes and drops comments, so a hidden "url(" cannot slip past a check. */
export function normaliseCss(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ')
    .replace(/\\([0-9a-f]{1,6})[ \t\n\r\f]?/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '�';
    })
    .replace(/\\([^\n0-9a-f])/gi, '$1')
    .toLowerCase();
}

/** Targets a style may load: only what is already in the page. */
function allowedTarget(target: string): boolean {
  const value = target
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim();
  return /^data:/i.test(value) || value.startsWith('#');
}

const FETCHING = /@import|image-set\s*\(|(?:^|[^\w-])(?:image|src|cross-fade|element)\s*\(/;

/** True if a piece of CSS could make the browser load something from outside the page. */
export function cssReachesOut(text: string): boolean {
  const css = normaliseCss(text);
  if (FETCHING.test(css)) return true;
  for (const match of css.matchAll(/url\s*\(\s*(['"]?)([\s\S]*?)\1\s*\)/g)) {
    if (!allowedTarget(match[2] ?? '')) return true;
  }
  // An unterminated url( would swallow the rest of the text as its address.
  const opened = css.match(/url\s*\(/g)?.length ?? 0;
  const closed = [...css.matchAll(/url\s*\(\s*(['"]?)([\s\S]*?)\1\s*\)/g)].length;
  return opened !== closed;
}

/**
 * The CSS with every reference to an outside resource removed, or null when it
 * cannot be cleaned without guessing (then the whole rule set is dropped).
 */
export function cleanCss(text: string): string | null {
  if (!cssReachesOut(text)) return text;
  const cleaned = text
    .replace(/@import[^;]*;?/gi, '')
    .replace(/url\s*\(\s*(['"]?)([\s\S]*?)\1\s*\)/gi, (whole, _quote, target: string) =>
      allowedTarget(target) ? whole : 'none',
    );
  return cssReachesOut(cleaned) ? null : cleaned;
}

/** Larger than any page or picture a word processor makes, in any unit (about 35 m in points). */
const ABSURD_LENGTH = 100_000;

/**
 * True if a CSS value holds a length no document needs, such as a picture
 * 7,874,020,000 pt wide: past a browser's own limit, it breaks the layout of
 * everything after it (Firefox draws the rest of the document at no size).
 */
export function absurdSize(value: string): boolean {
  const lengths = value
    .replace(/url\([^)]*\)|"[^"]*"|'[^']*'|#[0-9a-f]+/gi, ' ')
    .matchAll(
      /(-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(px|pt|pc|in|cm|mm|q|em|rem|ex|ch|vw|vh|vmin|vmax|%)?/gi,
    );
  for (const [, number, unit] of lengths) {
    if (unit && Math.abs(Number(number)) > ABSURD_LENGTH) return true;
  }
  return false;
}

/**
 * Splits a selector list at its top-level commas: not those inside brackets,
 * parentheses or quotes, nor an escaped one.
 */
export function splitSelectors(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let at = 0; at < list.length; at += 1) {
    const char = list[at];
    if (char === '\\') {
      at += 1;
    } else if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '(' || char === '[') {
      depth += 1;
    } else if (char === ')' || char === ']') {
      depth -= 1;
    } else if (char === ',' && depth === 0) {
      parts.push(list.slice(start, at).trim());
      start = at + 1;
    }
  }
  parts.push(list.slice(start).trim());
  return parts.filter((part) => part !== '');
}

/** The family names in a font-family value, unquoted and in lower case. */
export function fontFamilies(value: string): string[] {
  return splitSelectors(value)
    .map((family) =>
      family
        .replace(/^(['"])([\s\S]*)\1$/, '$2')
        .trim()
        .toLowerCase(),
    )
    .filter((family) => family !== '');
}

export type ViewReport = {
  name: string;
  size: number;
  pictures: number;
  pages: number;
  webLinks: number;
  blockedLinks: number;
  remote: number;
  altChunks: number;
  removedStyles: number;
};

/** The summary and details shown beside an open document. */
export function docxReadout(report: ViewReport): Readout {
  const sections: Readout['sections'] = [
    {
      kind: 'rows',
      rows: [
        { label: s.pages, value: s.count(report.pages) },
        { label: s.size, value: s.sizeValue(report.size) },
        { label: s.pictures, value: s.count(report.pictures) },
        { label: s.webLinks, value: s.count(report.webLinks), hint: s.webLinksHint },
      ],
    },
    { kind: 'note', tone: 'info', text: s.approximation },
  ];
  if (report.blockedLinks > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.blockedLinks(report.blockedLinks) });
  }
  if (report.remote > 0) {
    sections.push({ kind: 'note', tone: 'info', text: s.remoteParts(report.remote) });
  }
  if (report.altChunks > 0) {
    sections.push({ kind: 'note', tone: 'info', text: s.embeddedHtml(report.altChunks) });
  }
  if (report.removedStyles > 0) {
    sections.push({ kind: 'note', tone: 'info', text: s.removedStyles(report.removedStyles) });
  }
  sections.push({ kind: 'note', tone: 'neutral', text: s.notRendered });
  return { summary: { tone: 'ok', text: s.pagesShown(report.pages, report.name) }, sections };
}
