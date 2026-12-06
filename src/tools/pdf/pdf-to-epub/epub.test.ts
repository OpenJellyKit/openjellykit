import { XMLValidator } from 'fast-xml-parser';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { TextLine } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import {
  MAX_FILE_CHARACTERS,
  chapterParts,
  epubFileName,
  epubFiles,
  makeEpub,
  modifiedStamp,
  normalizeLanguage,
  startingLanguage,
  type BookMeta,
} from './epub';
import type { Chapter, OutlineEntry, PageLines } from './logic';
import type { Options } from './options';
import { s } from './strings';

const line = (text: string, y: number, size = 11): TextLine => ({ text, x: 72, y, size });

const meta = (extra: Partial<BookMeta> = {}): BookMeta => ({
  title: 'A Book',
  author: 'Ann Author',
  language: 'en',
  identifier: 'urn:uuid:12345678-1234-4123-8123-123456789abc',
  modified: new Date(Date.UTC(2026, 11, 5, 10, 4, 0, 123)),
  ...extra,
});

const options: Options = { chapters: 'auto', pagesPerChapter: 10, dropRunning: true };

const pages: PageLines[] = [
  { number: 1, lines: [line('Preface words.', 760)] },
  {
    number: 2,
    lines: [line('Chapter <One> & "Friends"', 800, 20), line('It began on a quiet day.', 760)],
  },
  { number: 3, lines: [line('Chapter Two', 800, 20), line('It ended well.', 760)] },
];

/** Reads the first local file header of a zip. */
function firstEntry(zip: Uint8Array) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const nameLength = view.getUint16(26, true);
  const extraLength = view.getUint16(28, true);
  const name = strFromU8(zip.subarray(30, 30 + nameLength));
  const start = 30 + nameLength + extraLength;
  return {
    signature: view.getUint32(0, true),
    method: view.getUint16(8, true),
    compressedSize: view.getUint32(18, true),
    extraLength,
    name,
    data: strFromU8(zip.subarray(start, start + view.getUint32(18, true))),
  };
}

function wellFormed(name: string, text: string) {
  const result = XMLValidator.validate(text);
  expect(result, name).toBe(true);
  // Characters XML forbids, which a validator may let through.
  expect(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/.test(text), name).toBe(false);
}

async function built(chosen: PageLines[] = pages, outline: OutlineEntry[] = [], m = meta()) {
  const result = await makeEpub(chosen, outline, m, options);
  const files = unzipSync(result.bytes);
  const text = (path: string) => strFromU8(files[path] ?? new Uint8Array());
  return { result, files, text };
}

describe('language and names', () => {
  it('accepts language tags and refuses the rest', () => {
    expect(normalizeLanguage('en')).toBe('en');
    expect(normalizeLanguage(' pt_BR ')).toBe('pt-BR');
    expect(normalizeLanguage('zh-Hant-TW')).toBe('zh-Hant-TW');
    for (const bad of ['', 'english!', 'e', 'en-', '<en>', 'x'.repeat(40)]) {
      expect(() => normalizeLanguage(bad)).toThrow(s.badLanguage);
    }
  });

  it('starts from the PDF language, then the browser, then English', () => {
    expect(startingLanguage('fr-FR', 'de')).toBe('fr-FR');
    expect(startingLanguage('not a tag', 'de-AT')).toBe('de-AT');
    expect(startingLanguage(null, undefined)).toBe('en');
  });

  it('names the file after the PDF', () => {
    expect(epubFileName('Report.PDF')).toBe('Report.epub');
    expect(epubFileName('.pdf')).toBe('book.epub');
  });

  it('writes the modified date to the second, in UTC', () => {
    expect(modifiedStamp(meta().modified)).toBe('2026-12-05T10:04:00Z');
  });
});

describe('the package', () => {
  it('puts mimetype first, stored uncompressed, with no extra field', async () => {
    const { result } = await built();
    const first = firstEntry(result.bytes);
    expect(first.signature).toBe(0x04034b50);
    expect(first.name).toBe('mimetype');
    expect(first.method).toBe(0);
    expect(first.extraLength).toBe(0);
    expect(first.data).toBe('application/epub+zip');
  });

  it('holds the container, package, navigation, styles and chapters, all well-formed', async () => {
    const { files, text } = await built();
    expect(Object.keys(files)).toEqual([
      'mimetype',
      'META-INF/container.xml',
      'OEBPS/content.opf',
      'OEBPS/nav.xhtml',
      'OEBPS/toc.ncx',
      'OEBPS/style.css',
      'OEBPS/chapter-001.xhtml',
      'OEBPS/chapter-002.xhtml',
      'OEBPS/chapter-003.xhtml',
    ]);
    for (const name of Object.keys(files)) {
      if (/\.(xml|opf|xhtml|ncx)$/.test(name)) wellFormed(name, text(name));
    }
    expect(text('META-INF/container.xml')).toContain('full-path="OEBPS/content.opf"');
  });

  it('declares the required metadata', async () => {
    const { text } = await built();
    const opf = text('OEBPS/content.opf');
    expect(opf).toContain('version="3.0" unique-identifier="book-id"');
    expect(opf).toContain(
      '<dc:identifier id="book-id">urn:uuid:12345678-1234-4123-8123-123456789abc</dc:identifier>',
    );
    expect(opf).toContain('<dc:title>A Book</dc:title>');
    expect(opf).toContain('<dc:language>en</dc:language>');
    expect(opf).toContain('<dc:creator>Ann Author</dc:creator>');
    expect(opf).toContain('<meta property="dcterms:modified">2026-12-05T10:04:00Z</meta>');
    expect(opf).toContain('properties="nav"');
  });

  it('leaves out the creator when there is no author', async () => {
    const { text } = await built(pages, [], meta({ author: '  ' }));
    expect(text('OEBPS/content.opf')).not.toContain('dc:creator');
  });

  it('links the navigation to every chapter, in order, with its title', async () => {
    const { result, text } = await built();
    expect(result.chapters).toEqual([s.openingPages, 'Chapter <One> & "Friends"', 'Chapter Two']);
    const nav = text('OEBPS/nav.xhtml');
    const links = [...nav.matchAll(/<a href="([^"]+)">([^<]*)<\/a>/g)].map((m) => [m[1], m[2]]);
    expect(links).toEqual([
      ['chapter-001.xhtml', s.openingPages],
      ['chapter-002.xhtml', 'Chapter &lt;One&gt; &amp; &quot;Friends&quot;'],
      ['chapter-003.xhtml', 'Chapter Two'],
    ]);
    expect(text('OEBPS/toc.ncx').match(/<navPoint /g)).toHaveLength(3);
    const opf = text('OEBPS/content.opf');
    expect([...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => m[1])).toEqual([
      'c001',
      'c002',
      'c003',
    ]);
  });

  it('writes headings and paragraphs, escaped, with the title once', async () => {
    const { text } = await built();
    const chapter = text('OEBPS/chapter-002.xhtml');
    expect(chapter).toContain('<h1>Chapter &lt;One&gt; &amp; &quot;Friends&quot;</h1>');
    expect(chapter.match(/<h1>/g)).toHaveLength(1);
    expect(chapter).toContain('<p>It began on a quiet day.</p>');
    expect(chapter).toContain('xml:lang="en" lang="en"');
    expect(text('OEBPS/chapter-001.xhtml')).toContain(`<h1>${s.openingPages}</h1>`);
  });

  it('keeps hostile titles, authors and bookmark names as text', async () => {
    const hostile = '<script>alert(1)</script> ]]> &amp; \u0000\u001b\ud800 "\'';
    const outline: OutlineEntry[] = [
      { title: hostile, page: 1, top: null, depth: 0 },
      { title: '<!-- x -->', page: 2, top: null, depth: 0 },
    ];
    const { files, text } = await built(pages, outline, meta({ title: hostile, author: hostile }));
    for (const name of Object.keys(files)) {
      if (/\.(xml|opf|xhtml|ncx)$/.test(name)) wellFormed(name, text(name));
    }
    const opf = text('OEBPS/content.opf');
    expect(opf).toContain(
      '<dc:title>&lt;script&gt;alert(1)&lt;/script&gt; ]]&gt; &amp;amp; &quot;&apos;</dc:title>',
    );
    expect(text('OEBPS/nav.xhtml')).toContain('&lt;!-- x --&gt;');
    expect(opf).not.toContain('<script>');
  });

  it('refuses an empty title or a bad language before doing the work', async () => {
    await expect(makeEpub(pages, [], meta({ title: ' \u0000 ' }), options)).rejects.toThrow(
      s.emptyTitle,
    );
    await expect(makeEpub(pages, [], meta({ language: 'english' }), options)).rejects.toThrow(
      ToolError,
    );
  });

  it('refuses a document without text', async () => {
    await expect(makeEpub([{ number: 1, lines: [] }], [], meta(), options)).rejects.toThrow(
      s.noText,
    );
  });

  it('splits a very long chapter into several files, linked once from the contents', () => {
    const big: Chapter = {
      title: 'Long',
      titled: false,
      paras: Array.from({ length: 5000 }, (_, i) => ({
        heading: 0,
        text: `Paragraph ${i} ${'word '.repeat(20)}`,
        page: 1,
        y: 0,
        size: 11,
      })),
    };
    const parts = chapterParts([big]);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((part) => part.body.length <= MAX_FILE_CHARACTERS + 200)).toBe(true);
    const files = epubFiles(meta(), [big]);
    const nav = files.find(([name]) => name === 'OEBPS/nav.xhtml')?.[1] ?? '';
    expect(nav.match(/<li>/g)).toHaveLength(1);
    const opf = files.find(([name]) => name === 'OEBPS/content.opf')?.[1] ?? '';
    expect(opf.match(/<itemref /g)).toHaveLength(parts.length);
  });

  it('lists every file of the package in the manifest once, with its media type', async () => {
    const outline: OutlineEntry[] = [
      { title: 'One', page: 2, top: null, depth: 0 },
      { title: 'Two', page: 3, top: null, depth: 0 },
    ];
    const { files, text } = await built(pages, outline);
    const opf = text('OEBPS/content.opf');
    const items = [...opf.matchAll(/<item id="([^"]+)" href="([^"]+)" media-type="([^"]+)"/g)];
    const hrefs = items.map((m) => m[2] ?? '');
    const packaged = Object.keys(files)
      .filter((name) => name.startsWith('OEBPS/') && name !== 'OEBPS/content.opf')
      .map((name) => name.slice('OEBPS/'.length));
    expect([...hrefs].sort()).toEqual([...packaged].sort());
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(new Set(items.map((m) => m[1])).size).toBe(items.length);
    const types: Record<string, string> = {
      xhtml: 'application/xhtml+xml',
      css: 'text/css',
      ncx: 'application/x-dtbncx+xml',
    };
    for (const [, , href, type] of items) {
      expect(type, href).toBe(types[href?.split('.').pop() ?? '']);
    }
    expect(opf.match(/properties="nav"/g)).toHaveLength(1);
    // The spine lists every content document but the navigation, in reading order.
    const spine = [...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => m[1]);
    const ids = new Map(items.map((m) => [m[1], m[2]]));
    expect(spine.map((id) => ids.get(id ?? ''))).toEqual([
      'chapter-001.xhtml',
      'chapter-002.xhtml',
      'chapter-003.xhtml',
    ]);
    // Every link of the navigation and the NCX resolves to a file in the package.
    const links = [
      ...text('OEBPS/nav.xhtml').matchAll(/href="([^"]+)"/g),
      ...text('OEBPS/toc.ncx').matchAll(/src="([^"]+)"/g),
    ].map((m) => m[1] ?? '');
    for (const link of links) expect(files[`OEBPS/${link}`], link).toBeDefined();
  });

  it('refuses language nonsense and accepts what the person corrects it to', async () => {
    for (const bad of ['english', 'en us', '123', 'en--us', 'fr-']) {
      await expect(makeEpub(pages, [], meta({ language: bad }), options)).rejects.toThrow(
        s.badLanguage,
      );
    }
    const { text } = await built(pages, [], meta({ language: 'de_CH' }));
    expect(text('OEBPS/content.opf')).toContain('<dc:language>de-CH</dc:language>');
  });

  it('makes hundreds of nested bookmarks into well-formed chapters in order', async () => {
    const count = 400;
    const many: PageLines[] = Array.from({ length: count }, (_, i) => ({
      number: i + 1,
      lines: [line(`Words of page ${'abcdefghij'[i % 10]}${i}, then more words.`, 700)],
    }));
    const outline: OutlineEntry[] = [];
    for (let i = count; i >= 1; i -= 1) {
      outline.push({ title: `Part <${i}>`, page: i, top: null, depth: 0 });
      outline.push({ title: `Section ${i}.1`, page: i, top: 650, depth: 1 });
    }
    const started = performance.now();
    const { result, files, text } = await built(many, outline);
    expect(performance.now() - started).toBeLessThan(10_000);
    expect(result.source).toBe('bookmarks');
    expect(result.chapters).toHaveLength(count);
    expect(result.chapters.slice(0, 2)).toEqual(['Part <1>', 'Part <2>']);
    for (const name of Object.keys(files)) {
      if (/\.(opf|xhtml|ncx)$/.test(name)) wellFormed(name, text(name));
    }
  });

  it('builds a 2,000-page book in bounded time', async () => {
    const many: PageLines[] = Array.from({ length: 2000 }, (_, i) => ({
      number: i + 1,
      lines: Array.from({ length: 30 }, (_, j) =>
        line(`Sentence ${j} of page ${i + 1}, which goes on for a while.`, 760 - j * 14),
      ),
    }));
    const started = performance.now();
    const { result, files } = await built(many);
    expect(performance.now() - started).toBeLessThan(15_000);
    expect(result.chapters).toHaveLength(200);
    expect(Object.keys(files).filter((name) => name.endsWith('.xhtml'))).toHaveLength(201);
  });
});
