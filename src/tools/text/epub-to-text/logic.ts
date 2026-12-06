import { isToolError, ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { convertDocument, type Format } from './content';
import { tokens } from './markup';
import type { Options } from './options';
import { s } from './strings';

export type EpubChapter = { title: string; body: string };

export type EpubBook = {
  title: string;
  authors: string[];
  chapters: EpubChapter[];
  /** Documents in the reading order that held no text (a cover image, a blank page) or were missing. */
  skipped: number;
};

export type TextFile = { name: string; text: string };

/** One chapter's markup is rarely more than a few megabytes; the header that claims more is lying. */
export const MAX_ENTRY_BYTES = 64 * 1024 * 1024;
/** Everything unpacked from one book: the text documents only, never its images. */
export const MAX_TOTAL_BYTES = 256 * 1024 * 1024;

const CONTAINER = code`META-INF/container.xml`;
const ENCRYPTION = code`META-INF/encryption.xml`;
const PACKAGE_TYPE = 'application/oebps-package+xml';
/** Font obfuscation from the EPUB and Adobe specifications hides fonts, not text. */
const FONT_OBFUSCATION = new Set([
  'http://www.idpf.org/2008/embedding',
  'http://ns.adobe.com/pdf/enc#RC',
]);
const DOCUMENT_TYPES = new Set([
  'application/xhtml+xml',
  'text/html',
  'application/xml',
  'text/xml',
]);
const DOCUMENT_EXTENSION = /\.(x?html?|xml)$/i;

type Entries = Record<string, Uint8Array>;

/** Unpacks only the entries `wanted` names, refusing sizes beyond the limits above. */
async function unpack(archive: Uint8Array, wanted: (name: string) => boolean): Promise<Entries> {
  const { unzipSync } = await import('fflate');
  let total = 0;
  try {
    return unzipSync(archive, {
      filter: (file) => {
        if (!wanted(file.name)) return false;
        total += file.originalSize;
        if (file.originalSize > MAX_ENTRY_BYTES || total > MAX_TOTAL_BYTES) {
          throw new ToolError(s.tooLarge, { detail: s.tooLargeDetail });
        }
        return true;
      },
    });
  } catch (error) {
    if (isToolError(error)) throw error;
    throw new ToolError(s.damaged, { detail: s.damagedDetail });
  }
}

/** Text in UTF-8 unless a byte order mark or the XML declaration says otherwise. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 200));
  const declared = /^\s*<\?xml[^>]*\bencoding\s*=\s*["']([A-Za-z0-9._-]+)["']/.exec(head)?.[1];
  if (declared && !/^utf-?8$/i.test(declared)) {
    try {
      return new TextDecoder(declared).decode(bytes);
    } catch {
      // A label the browser does not know: UTF-8 is by far the likeliest truth.
    }
  }
  return new TextDecoder('utf-8').decode(bytes);
}

/** Resolves a manifest href against the folder of the package file, as a path inside the zip. */
export function resolvePath(base: string, href: string): string {
  let path = href.split('#')[0]?.split('?')[0] ?? '';
  try {
    path = decodeURIComponent(path);
  } catch {
    // A stray % is part of the name.
  }
  const parts = path.startsWith('/') ? [] : base.split('/').filter(Boolean);
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') parts.pop();
    else parts.push(segment);
  }
  return parts.join('/');
}

type ManifestItem = { href: string; type: string };

type PackageInfo = {
  title: string;
  authors: string[];
  manifest: Map<string, ManifestItem>;
  spine: string[];
};

/** Reads the package document: its title and authors, its files, and their reading order. */
export function readPackage(source: string): PackageInfo {
  const manifest = new Map<string, ManifestItem>();
  const spine: string[] = [];
  let title = '';
  const authors: string[] = [];
  let collecting: 'title' | 'creator' | null = null;
  let text = '';
  let inMetadata = false;
  for (const token of tokens(source)) {
    if (token.kind === 'open') {
      if (token.name === 'metadata') inMetadata = true;
      else if (token.name === 'item') {
        const id = token.attrs.get('id');
        const href = token.attrs.get('href');
        if (id && href)
          manifest.set(id, { href, type: (token.attrs.get('media-type') ?? '').toLowerCase() });
      } else if (token.name === 'itemref') {
        const idref = token.attrs.get('idref');
        if (idref) spine.push(idref);
      } else if (inMetadata && (token.name === 'title' || token.name === 'creator')) {
        if (!token.selfClosing) {
          collecting = token.name;
          text = '';
        }
      }
    } else if (token.kind === 'text') {
      if (collecting) text += token.text;
    } else if (token.name === 'metadata') {
      inMetadata = false;
    } else if (collecting && token.name === collecting) {
      const value = text.replace(/\s+/g, ' ').trim();
      if (value && collecting === 'title' && !title) title = value;
      if (value && collecting === 'creator') authors.push(value);
      collecting = null;
    }
  }
  return { title, authors, manifest, spine };
}

/** Paths inside the zip that encryption.xml says are encrypted with something other than font obfuscation. */
export function encryptedPaths(source: string): Set<string> {
  const paths = new Set<string>();
  let algorithm = '';
  for (const token of tokens(source)) {
    if (token.kind !== 'open') {
      if (token.kind === 'close' && token.name === 'encrypteddata') algorithm = '';
      continue;
    }
    if (token.name === 'encryptionmethod') algorithm = token.attrs.get('algorithm') ?? '';
    if (token.name === 'cipherreference' && !FONT_OBFUSCATION.has(algorithm)) {
      paths.add(resolvePath('', token.attrs.get('uri') ?? ''));
    }
  }
  return paths;
}

export async function readEpub(archive: Uint8Array, format: Format): Promise<EpubBook> {
  if (archive.length < 4 || archive[0] !== 0x50 || archive[1] !== 0x4b) {
    throw new ToolError(s.notEpub, { detail: s.notEpubDetail });
  }
  const meta = await unpack(archive, (name) => name === CONTAINER || name === ENCRYPTION);
  const container = meta[CONTAINER];
  if (!container) throw new ToolError(s.notEpub, { detail: s.notEpubDetail });

  let packagePath = '';
  for (const token of tokens(decodeText(container))) {
    if (token.kind !== 'open' || token.name !== 'rootfile') continue;
    const path = token.attrs.get('full-path');
    if (!path) continue;
    const type = token.attrs.get('media-type') ?? PACKAGE_TYPE;
    if (!packagePath || type === PACKAGE_TYPE) packagePath = resolvePath('', path);
    if (type === PACKAGE_TYPE) break;
  }
  if (!packagePath) throw new ToolError(s.noChapters);

  const packageEntry = (await unpack(archive, (name) => name === packagePath))[packagePath];
  if (!packageEntry) throw new ToolError(s.noPackage, { detail: s.noPackageDetail(packagePath) });
  const info = readPackage(decodeText(packageEntry));
  const base = packagePath.includes('/') ? packagePath.slice(0, packagePath.lastIndexOf('/')) : '';

  const order: string[] = [];
  for (const idref of info.spine) {
    const item = info.manifest.get(idref);
    if (!item) continue;
    const path = resolvePath(base, item.href);
    if (DOCUMENT_TYPES.has(item.type) || (!item.type && DOCUMENT_EXTENSION.test(path))) {
      order.push(path);
    }
  }
  if (order.length === 0) throw new ToolError(s.noChapters);

  const encryption = meta[ENCRYPTION];
  if (encryption) {
    const locked = encryptedPaths(decodeText(encryption));
    if (order.some((path) => locked.has(path))) {
      throw new ToolError(s.protectedBook, { detail: s.protectedDetail });
    }
  }

  const wanted = new Set(order);
  const documents = await unpack(archive, (name) => wanted.has(name));
  const chapters: EpubChapter[] = [];
  let skipped = 0;
  for (const path of order) {
    const bytes = documents[path];
    const chapter = bytes ? convertDocument(decodeText(bytes), format) : null;
    if (!chapter?.body) {
      skipped += 1;
      continue;
    }
    chapters.push(chapter);
  }
  if (chapters.length === 0) throw new ToolError(s.noText, { detail: s.noTextDetail });
  return { title: info.title, authors: info.authors, chapters, skipped };
}

function byline(authors: readonly string[]): string {
  if (authors.length === 0) return '';
  const last = authors.at(-1) ?? '';
  const list = authors.length === 1 ? last : s.authorList(authors.slice(0, -1).join(', '), last);
  return s.byline(list);
}

/** A file name made from a title: no path separators or characters file systems refuse. */
export function safeName(title: string): string {
  return title
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, 60)
    .trim();
}

/** The book as one file, or as one file per chapter. */
export function bookFiles(book: EpubBook, options: Options, sourceName: string): TextFile[] {
  const extension = options.format === 'markdown' ? 'md' : 'txt';
  const stem = safeName(sourceName.replace(/\.epub$/i, '')) || safeName(book.title) || code`book`;
  if (options.split === 'chapters') {
    const width = Math.max(2, String(book.chapters.length).length);
    return book.chapters.map((chapter, index) => {
      const number = String(index + 1).padStart(width, '0');
      const name = safeName(chapter.title);
      return {
        name: name
          ? code`${stem}/${number} ${name}.${extension}`
          : code`${stem}/${number}.${extension}`,
        text: `${chapter.body}\n`,
      };
    });
  }

  const header: string[] = [];
  const by = byline(book.authors);
  if (options.format === 'markdown') {
    if (book.title) header.push(code`# ${book.title}`);
    if (by) header.push(code`*${by}*`);
  } else {
    if (book.title) header.push(book.title);
    if (by) header.push(by);
  }
  const separator = options.format === 'markdown' ? '\n\n' : '\n\n\n';
  const body = book.chapters.map((chapter) => chapter.body).join(separator);
  const text = header.length > 0 ? `${header.join('\n\n')}${separator}${body}` : body;
  return [{ name: code`${stem}.${extension}`, text: `${text}\n` }];
}
