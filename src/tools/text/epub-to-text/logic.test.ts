import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { convertDocument } from './content';
import {
  bookFiles,
  decodeText,
  encryptedPaths,
  readEpub,
  resolvePath,
  safeName,
  type EpubBook,
} from './logic';
import { decodeEntities, tokens } from './markup';
import { s } from './strings';

const CONTAINER = `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;

function opf(items: string, spine: string, metadata = '') {
  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>The Lighthouse Keeper</dc:title>
    <dc:creator>Mara Ellis</dc:creator>
    <dc:creator>Tom Reyes</dc:creator>
    ${metadata}
  </metadata>
  <manifest>${items}</manifest>
  <spine>${spine}</spine>
</package>`;
}

const page = (body: string, title = 'The Lighthouse Keeper') =>
  `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>${title}</title><style>p { margin: 0 }</style></head>
<body>${body}</body></html>`;

const COVER = page('<div class="cover"><img src="../images/cover.jpg" alt=""/></div>');
const CHAPTER_ONE = page(`
  <section epub:type="chapter">
    <h1>Chapter 1: The <em>Storm</em></h1>
    <p>The wind rose at dusk&#8212;first a sigh, then a roar.</p>
    <p>Ada said, &ldquo;Light the <strong>lamp</strong>&rdquo;<span epub:type="pagebreak" id="p12">12</span> and waited.</p>
    <blockquote><p>Keep the light burning.</p></blockquote>
  </section>`);
const CHAPTER_TWO = page(`
  <h2>Chapter 2</h2>
  <p>She listed what was left:</p>
  <ul><li>oil</li><li>wicks<ul><li>cotton</li></ul></li></ul>
  <ol><li>Climb</li><li>Wait</li></ol>
  <p>Line one<br/>line two</p>
  <pre><code>log: 03:00 *calm*</code></pre>
  <hr/>
  <p>1999. A year like no other.</p>`);

function epub(files: Record<string, string | Uint8Array>): Uint8Array {
  const entries: Record<string, Uint8Array> = { mimetype: strToU8('application/epub+zip') };
  for (const [name, content] of Object.entries(files)) {
    entries[name] = typeof content === 'string' ? strToU8(content) : content;
  }
  return zipSync(entries);
}

const ITEMS = `
  <item id="cover" href="Text/cover.xhtml" media-type="application/xhtml+xml"/>
  <item id="c1" href="Text/chapter%201.xhtml" media-type="application/xhtml+xml"/>
  <item id="c2" href="Text/../Text/chapter2.xhtml#start" media-type="application/xhtml+xml"/>
  <item id="img" href="images/cover.jpg" media-type="image/jpeg"/>
  <item id="__proto__" href="Text/extra.xhtml" media-type="application/xhtml+xml"/>`;
const SPINE =
  '<itemref idref="cover"/><itemref idref="c1"/><itemref idref="c2"/><itemref idref="img"/>';

const BOOK = epub({
  'META-INF/container.xml': CONTAINER,
  'OEBPS/content.opf': opf(ITEMS, SPINE),
  'OEBPS/Text/cover.xhtml': COVER,
  'OEBPS/Text/chapter 1.xhtml': CHAPTER_ONE,
  'OEBPS/Text/chapter2.xhtml': CHAPTER_TWO,
});

async function failure(promise: Promise<unknown>): Promise<ToolError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('readEpub', () => {
  it('reads the title, the authors and the chapters in reading order', async () => {
    const book = await readEpub(BOOK, 'text');
    expect(book.title).toBe('The Lighthouse Keeper');
    expect(book.authors).toEqual(['Mara Ellis', 'Tom Reyes']);
    expect(book.chapters.map((chapter) => chapter.title)).toEqual([
      'Chapter 1: The Storm',
      'Chapter 2',
    ]);
    // The cover holds only a picture; the image in the spine is not a document.
    expect(book.skipped).toBe(1);
  });

  it('extracts plain text', async () => {
    const book = await readEpub(BOOK, 'text');
    expect(book.chapters[0]?.body).toBe(
      [
        'Chapter 1: The Storm',
        'The wind rose at dusk—first a sigh, then a roar.',
        'Ada said, “Light the lamp” and waited.',
        '    Keep the light burning.',
      ].join('\n\n'),
    );
    expect(book.chapters[1]?.body).toBe(
      [
        'Chapter 2',
        'She listed what was left:',
        '- oil\n- wicks\n  - cotton',
        '1. Climb\n2. Wait',
        'Line one\nline two',
        'log: 03:00 *calm*',
        '* * *',
        '1999. A year like no other.',
      ].join('\n\n'),
    );
  });

  it('extracts Markdown', async () => {
    const book = await readEpub(BOOK, 'markdown');
    expect(book.chapters[0]?.body).toBe(
      [
        '# Chapter 1: The *Storm*',
        'The wind rose at dusk—first a sigh, then a roar.',
        'Ada said, “Light the **lamp**” and waited.',
        '> Keep the light burning.',
      ].join('\n\n'),
    );
    expect(book.chapters[1]?.body).toBe(
      [
        '## Chapter 2',
        'She listed what was left:',
        '- oil\n- wicks\n    - cotton',
        '1. Climb\n2. Wait',
        'Line one\\\nline two',
        '```\nlog: 03:00 *calm*\n```',
        '* * *',
        '1999\\. A year like no other.',
      ].join('\n\n'),
    );
  });

  it('refuses a book whose chapters are encrypted', async () => {
    const encryption = `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"
      xmlns:enc="http://www.w3.org/2001/04/xmlenc#">
      <enc:EncryptedData><enc:EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/>
      <enc:CipherData><enc:CipherReference URI="OEBPS/Text/chapter%201.xhtml"/></enc:CipherData></enc:EncryptedData>
    </encryption>`;
    const locked = epub({
      'META-INF/container.xml': CONTAINER,
      'META-INF/encryption.xml': encryption,
      'OEBPS/content.opf': opf(ITEMS, SPINE),
      'OEBPS/Text/chapter 1.xhtml': 'binary',
    });
    const error = await failure(readEpub(locked, 'text'));
    expect(error.message).toBe(s.protectedBook);
    expect(error.detail).toBe(s.protectedDetail);
  });

  it('reads a book whose only encryption is font obfuscation', async () => {
    const encryption = `<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/>
      <CipherData><CipherReference URI="OEBPS/fonts/serif.otf"/></CipherData></EncryptedData></encryption>`;
    const book = epub({
      'META-INF/container.xml': CONTAINER,
      'META-INF/encryption.xml': encryption,
      'OEBPS/content.opf': opf(ITEMS, SPINE),
      'OEBPS/Text/chapter2.xhtml': CHAPTER_TWO,
    });
    const read = await readEpub(book, 'text');
    expect(read.chapters).toHaveLength(1);
    // The cover and the first chapter are missing from this archive.
    expect(read.skipped).toBe(2);
  });

  it('explains every way a file can fail', async () => {
    expect((await failure(readEpub(strToU8('%PDF-1.7'), 'text'))).message).toBe(s.notEpub);
    expect((await failure(readEpub(zipSync({ 'a.txt': strToU8('hi') }), 'text'))).message).toBe(
      s.notEpub,
    );
    const noPackage = await failure(
      readEpub(epub({ 'META-INF/container.xml': CONTAINER }), 'text'),
    );
    expect(noPackage.message).toBe(s.noPackage);
    expect(noPackage.detail).toBe(s.noPackageDetail('OEBPS/content.opf'));
    const noSpine = epub({
      'META-INF/container.xml': CONTAINER,
      'OEBPS/content.opf': opf(ITEMS, ''),
    });
    expect((await failure(readEpub(noSpine, 'text'))).message).toBe(s.noChapters);
    const picturesOnly = epub({
      'META-INF/container.xml': CONTAINER,
      'OEBPS/content.opf': opf(ITEMS, '<itemref idref="cover"/>'),
      'OEBPS/Text/cover.xhtml': COVER,
    });
    expect((await failure(readEpub(picturesOnly, 'text'))).message).toBe(s.noText);
    const truncated = BOOK.subarray(0, Math.floor(BOOK.length / 2));
    expect((await failure(readEpub(truncated, 'text'))).message).toBe(s.damaged);
  });

  it('refuses an entry whose header claims an enormous size', async () => {
    const zip = zipSync(
      {
        'META-INF/container.xml': strToU8(CONTAINER),
        'OEBPS/content.opf': strToU8(opf(ITEMS, SPINE)),
        'OEBPS/Text/chapter2.xhtml': strToU8(CHAPTER_TWO),
      },
      { level: 0 },
    );
    // Rewrite the uncompressed size of the last central directory entry to 4 GB.
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    let last = -1;
    for (let at = 0; at < zip.length - 4; at += 1) {
      if (view.getUint32(at, true) === 0x02014b50) last = at;
    }
    view.setUint32(last + 24, 0xfffffff0, true);
    expect((await failure(readEpub(zip, 'text'))).message).toBe(s.tooLarge);
  });

  it('copes with markup a strict parser would reject', async () => {
    const sloppy = epub({
      'META-INF/container.xml': CONTAINER,
      'OEBPS/content.opf': opf(ITEMS, '<itemref idref="c1"/>'),
      'OEBPS/Text/chapter 1.xhtml':
        '<html><body><p>Open paragraph &nbsp;with&nbsp;spaces<p>a < b and c > d &unknown; &#0; <b>bold<p>last',
    });
    const book = await readEpub(sloppy, 'text');
    expect(book.chapters[0]?.body).toBe(
      'Open paragraph \u00a0with\u00a0spaces\n\na < b and c > d &unknown; &#0; bold\n\nlast',
    );
  });

  it('converts a long book quickly', async () => {
    const paragraph = `<p>${'Words of a long novel, with <em>emphasis</em> now and then. '.repeat(20)}</p>`;
    const files: Record<string, string> = { 'META-INF/container.xml': CONTAINER };
    let items = '';
    let spine = '';
    for (let index = 0; index < 150; index += 1) {
      files[`OEBPS/c${index}.xhtml`] = page(`<h1>Chapter ${index + 1}</h1>${paragraph.repeat(40)}`);
      items += `<item id="c${index}" href="c${index}.xhtml" media-type="application/xhtml+xml"/>`;
      spine += `<itemref idref="c${index}"/>`;
    }
    files['OEBPS/content.opf'] = opf(items, spine);
    const started = performance.now();
    const book = await readEpub(epub(files), 'markdown');
    expect(book.chapters).toHaveLength(150);
    expect(book.chapters[149]?.title).toBe('Chapter 150');
    expect(performance.now() - started).toBeLessThan(10_000);
  });
});

describe('bookFiles', () => {
  const book: EpubBook = {
    title: 'The Lighthouse Keeper',
    authors: ['Mara Ellis', 'Tom Reyes', 'Lin Wu'],
    chapters: [
      { title: 'Chapter 1: The Storm', body: 'One' },
      { title: '', body: 'Two' },
    ],
    skipped: 0,
  };

  it('writes one text file with a header', () => {
    expect(bookFiles(book, { format: 'text', split: 'book' }, 'keeper.epub')).toEqual([
      {
        name: 'keeper.txt',
        text: 'The Lighthouse Keeper\n\nby Mara Ellis, Tom Reyes and Lin Wu\n\n\nOne\n\n\nTwo\n',
      },
    ]);
  });

  it('writes one Markdown file with a header', () => {
    expect(bookFiles(book, { format: 'markdown', split: 'book' }, 'keeper.EPUB')).toEqual([
      {
        name: 'keeper.md',
        text: '# The Lighthouse Keeper\n\n*by Mara Ellis, Tom Reyes and Lin Wu*\n\nOne\n\nTwo\n',
      },
    ]);
  });

  it('writes one file per chapter in a folder, numbered in order', () => {
    expect(bookFiles(book, { format: 'text', split: 'chapters' }, 'keeper.epub')).toEqual([
      { name: 'keeper/01 Chapter 1 The Storm.txt', text: 'One\n' },
      { name: 'keeper/02.txt', text: 'Two\n' },
    ]);
  });
});

describe('helpers', () => {
  it('resolves manifest paths', () => {
    expect(resolvePath('OEBPS', 'Text/ch%201.xhtml#p3')).toBe('OEBPS/Text/ch 1.xhtml');
    expect(resolvePath('OEBPS/Text', '../Images/a.jpg')).toBe('OEBPS/Images/a.jpg');
    expect(resolvePath('', './a/./b.xhtml')).toBe('a/b.xhtml');
    expect(resolvePath('OEBPS', '../../../etc/passwd')).toBe('etc/passwd');
    expect(resolvePath('OEBPS', '100%.xhtml')).toBe('OEBPS/100%.xhtml');
  });

  it('decodes UTF-16 and declared encodings', () => {
    const utf16 = new Uint8Array([0xff, 0xfe, 0x48, 0x00, 0xe9, 0x00]);
    expect(decodeText(utf16)).toBe('Hé');
    const latin1 = new Uint8Array([
      ...strToU8('<?xml version="1.0" encoding="ISO-8859-1"?>'),
      0xe9,
    ]);
    expect(decodeText(latin1).endsWith('é')).toBe(true);
    expect(decodeText(strToU8('café \u{1f600}'))).toBe('café \u{1f600}');
  });

  it('decodes character references', () => {
    expect(decodeEntities('&amp;&lt;&#233;&#xE9;&hellip;&bogus;&#x110000;')).toBe(
      '&<éé…&bogus;&#x110000;',
    );
  });

  it('reads tags with quoted > and prefixed names', () => {
    const list = [...tokens('<a title="x > y" epub:type=\'noteref\'>t</a>')];
    expect(list[0]).toMatchObject({ kind: 'open', name: 'a' });
    expect(list[0]?.kind === 'open' ? list[0].attrs.get('title') : '').toBe('x > y');
    expect(list[0]?.kind === 'open' ? list[0].attrs.get('epub:type') : '').toBe('noteref');
  });

  it('survives a quote that never closes without slowing down', () => {
    const hostile = `<p>${'<a title="'.repeat(20_000)}`;
    const started = performance.now();
    expect(() => [...tokens(hostile)]).not.toThrow();
    expect(performance.now() - started).toBeLessThan(5000);
  });

  it('finds encrypted paths', () => {
    expect(
      encryptedPaths(
        '<EncryptedData><EncryptionMethod Algorithm="aes"/><CipherReference URI="a%20b.xhtml"/></EncryptedData>',
      ),
    ).toEqual(new Set(['a b.xhtml']));
  });

  it('makes safe file names', () => {
    expect(safeName('Part 1/2: "Why?"')).toBe('Part 12 Why');
    expect(safeName('..')).toBe('');
  });

  it('keeps text in other scripts and drops ruby annotations', () => {
    const chapter = convertDocument(
      '<body><h1>第一章</h1><p><ruby>漢<rt>かん</rt>字</ruby>と Ελληνικά 😀</p></body>',
      'text',
    );
    expect(chapter).toEqual({ title: '第一章', body: '第一章\n\n漢字と Ελληνικά 😀' });
  });

  it('fences code holding a great many backtick runs', () => {
    const code = '`a'.repeat(200_000);
    const markdown = convertDocument(`<pre>${code}</pre><p><code>${code}</code></p>`, 'markdown');
    expect(markdown.body.startsWith('```\n`a`a')).toBe(true);
    expect(markdown.body).toContain('\n```\n\n`` `a`a');
  });

  it('drops the fallback parentheses around ruby readings too', () => {
    const chapter = convertDocument(
      '<p><ruby>漢<rp>(</rp><rt>kan</rt><rp>)</rp></ruby>字</p>',
      'text',
    );
    expect(chapter.body).toBe('漢字');
  });

  it('escapes Markdown punctuation in text', () => {
    const chapter = convertDocument('<p>a_b *c* [d] #e - f</p><p>- not a list</p>', 'markdown');
    expect(chapter.body).toBe('a\\_b \\*c\\* \\[d\\] \\#e - f\n\n\\- not a list');
  });

  it('uses the document title when there is no heading', () => {
    expect(convertDocument('<head><title> Prologue </title></head><p>x</p>', 'text').title).toBe(
      'Prologue',
    );
  });
});
