/**
 * The EPUB 3 package: the container, the package document, the navigation
 * document (plus an NCX for older readers) and one XHTML file per chapter,
 * zipped with the `mimetype` entry first and stored uncompressed.
 */
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import {
  bookStructure,
  cleanText,
  escapeXml,
  type Chapter,
  type ChapterSource,
  type OutlineEntry,
  type PageLines,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

export type BookMeta = {
  title: string;
  author: string;
  language: string;
  /** A URN that stays with this book, usually `urn:uuid:…`. */
  identifier: string;
  modified: Date;
};

/** A chapter's text is split into further files past this many characters: some readers slow down or fail on very large files. */
export const MAX_FILE_CHARACTERS = 200_000;

const LANGUAGE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/;

/** A BCP 47 language tag as an EPUB wants it: "en_us" -> "en-us". Throws when it is not one. */
export function normalizeLanguage(language: string): string {
  const tag = language.trim().replace(/_/g, '-');
  if (!LANGUAGE.test(tag) || tag.length > 35) throw new ToolError(s.badLanguage);
  return tag;
}

/** The language to start from: the PDF's, then the browser's, then English. */
export function startingLanguage(fromPdf: string | null, fromBrowser: string | undefined): string {
  for (const candidate of [fromPdf, fromBrowser]) {
    if (!candidate) continue;
    try {
      return normalizeLanguage(candidate);
    } catch {
      // Not a usable tag; try the next.
    }
  }
  return 'en';
}

/** "Report.pdf" -> "Report.epub". */
export function epubFileName(pdfName: string): string {
  return `${pdfName.replace(/\.pdf$/i, '').trim() || 'book'}.epub`;
}

/** "2026-12-05T10:04:00Z": the form `dcterms:modified` requires, to the second. */
export function modifiedStamp(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

type Part = { id: string; href: string; chapter: number; body: string };

function headingFor(level: number): number {
  return Math.min(6, level + 1);
}

/**
 * Each chapter as one or more XHTML bodies. The chapter's title is its h1:
 * the first paragraph when it already is the title, otherwise added. Other
 * headings are one level below their size rank.
 */
export function chapterParts(chapters: readonly Chapter[]): Part[] {
  const parts: Part[] = [];
  chapters.forEach((chapter, index) => {
    const number = String(index + 1).padStart(3, '0');
    const blocks: string[] = [];
    let paras = chapter.paras;
    if (chapter.titled && paras[0]) {
      blocks.push(code`<h1>${escapeXml(cleanText(paras[0].text))}</h1>`);
      paras = paras.slice(1);
    } else {
      blocks.push(code`<h1>${escapeXml(cleanText(chapter.title))}</h1>`);
    }
    for (const para of paras) {
      const text = escapeXml(cleanText(para.text));
      if (text === '') continue;
      if (para.heading > 0) {
        const tag = `h${headingFor(para.heading)}`;
        blocks.push(code`<${tag}>${text}</${tag}>`);
      } else {
        blocks.push(code`<p>${text}</p>`);
      }
    }
    let body = '';
    let piece = 1;
    const flush = () => {
      const suffix = piece === 1 ? '' : `-${piece}`;
      parts.push({
        id: code`c${number}${suffix}`,
        href: code`chapter-${number}${suffix}.xhtml`,
        chapter: index,
        body,
      });
      piece += 1;
      body = '';
    };
    for (const block of blocks) {
      if (body !== '' && body.length + block.length > MAX_FILE_CHARACTERS) flush();
      body += `${block}\n`;
    }
    flush();
  });
  return parts;
}

const XML_DECLARATION = code`<?xml version="1.0" encoding="UTF-8"?>`;

function xhtml(title: string, language: string, body: string, extraNamespace = ''): string {
  const lang = escapeXml(language);
  return code`${XML_DECLARATION}
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"${extraNamespace} xml:lang="${lang}" lang="${lang}">
<head>
<meta charset="UTF-8"/>
<title>${escapeXml(cleanText(title))}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
${body}</body>
</html>
`;
}

const CONTAINER = code`${XML_DECLARATION}
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles>
<rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
</rootfiles>
</container>
`;

const STYLE = code`body{margin:0 5%;line-height:1.5}
h1,h2,h3,h4,h5,h6{line-height:1.25;page-break-after:avoid;break-after:avoid}
h1{margin:1.5em 0 1em}
p{margin:0 0 .8em}
nav ol{list-style:none;padding-left:0}
`;

/** Every file of the EPUB, in the order they go into the zip: `mimetype` first. */
export function epubFiles(meta: BookMeta, chapters: readonly Chapter[]): [string, string][] {
  const title = cleanText(meta.title);
  if (title === '') throw new ToolError(s.emptyTitle);
  const language = normalizeLanguage(meta.language);
  const author = cleanText(meta.author);
  const identifier = escapeXml(cleanText(meta.identifier));
  const parts = chapterParts(chapters);
  const firstParts = parts.filter((part, i) => parts[i - 1]?.chapter !== part.chapter);
  const chapterTitles = chapters.map(
    (chapter, i) => cleanText(chapter.title) || s.chapterNumber(i + 1),
  );

  const manifest = parts
    .map(
      (part) =>
        code`<item id="${part.id}" href="${part.href}" media-type="application/xhtml+xml"/>`,
    )
    .join('\n');
  const spine = parts.map((part) => code`<itemref idref="${part.id}"/>`).join('\n');
  const opf = code`${XML_DECLARATION}
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="${escapeXml(language)}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="book-id">${identifier}</dc:identifier>
<dc:title>${escapeXml(title)}</dc:title>
<dc:language>${escapeXml(language)}</dc:language>
${author === '' ? '' : code`<dc:creator>${escapeXml(author)}</dc:creator>\n`}<meta property="dcterms:modified">${modifiedStamp(meta.modified)}</meta>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="css" href="style.css" media-type="text/css"/>
${manifest}
</manifest>
<spine toc="ncx">
${spine}
</spine>
</package>
`;

  const navItems = firstParts
    .map(
      (part) =>
        code`<li><a href="${part.href}">${escapeXml(chapterTitles[part.chapter] ?? '')}</a></li>`,
    )
    .join('\n');
  const nav = xhtml(
    s.contents,
    language,
    code`<nav epub:type="toc" id="toc">
<h1>${escapeXml(s.contents)}</h1>
<ol>
${navItems}
</ol>
</nav>
`,
  );

  const navPoints = firstParts
    .map(
      (part, i) => code`<navPoint id="p${i + 1}" playOrder="${i + 1}">
<navLabel><text>${escapeXml(chapterTitles[part.chapter] ?? '')}</text></navLabel>
<content src="${part.href}"/>
</navPoint>`,
    )
    .join('\n');
  const ncx = code`${XML_DECLARATION}
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="${escapeXml(language)}">
<head>
<meta name="dtb:uid" content="${identifier}"/>
<meta name="dtb:depth" content="1"/>
<meta name="dtb:totalPageCount" content="0"/>
<meta name="dtb:maxPageNumber" content="0"/>
</head>
<docTitle><text>${escapeXml(title)}</text></docTitle>
<navMap>
${navPoints}
</navMap>
</ncx>
`;

  const files: [string, string][] = [
    ['mimetype', 'application/epub+zip'],
    [code`META-INF/container.xml`, CONTAINER],
    [code`OEBPS/content.opf`, opf],
    [code`OEBPS/nav.xhtml`, nav],
    [code`OEBPS/toc.ncx`, ncx],
    [code`OEBPS/style.css`, STYLE],
  ];
  for (const part of parts) {
    files.push([
      `OEBPS/${part.href}`,
      xhtml(chapterTitles[part.chapter] ?? '', language, part.body),
    ]);
  }
  return files;
}

/** Zips the files in the order given; `mimetype` is stored, the rest deflated. */
export async function zipEpub(
  files: readonly [string, string][],
  modified: Date,
): Promise<Uint8Array> {
  const { zipSync, strToU8 } = await import('fflate');
  const entries: Record<string, [Uint8Array, { level: 0 | 9; mtime: Date }]> = {};
  for (const [path, text] of files) {
    Object.defineProperty(entries, path, {
      value: [strToU8(text), { level: path === 'mimetype' ? 0 : 9, mtime: modified }],
      enumerable: true,
    });
  }
  return zipSync(entries);
}

export type EpubResult = {
  bytes: Uint8Array;
  chapters: string[];
  source: ChapterSource;
  missing: ('bookmarks' | 'headings')[];
  dropped: number;
  emptyPages: number[];
};

/** The whole job: structure from the pages, then the package. */
export async function makeEpub(
  pages: readonly PageLines[],
  outline: readonly OutlineEntry[],
  meta: BookMeta,
  options: Options,
): Promise<EpubResult> {
  // Check what the person typed before the long part.
  if (cleanText(meta.title) === '') throw new ToolError(s.emptyTitle);
  normalizeLanguage(meta.language);
  const structure = bookStructure(pages, outline, options);
  const bytes = await zipEpub(epubFiles(meta, structure.chapters), meta.modified);
  return {
    bytes,
    chapters: structure.chapters.map(
      (chapter, i) => cleanText(chapter.title) || s.chapterNumber(i + 1),
    ),
    source: structure.source,
    missing: structure.missing,
    dropped: structure.dropped,
    emptyPages: structure.emptyPages,
  };
}
