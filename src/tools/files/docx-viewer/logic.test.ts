import { Document, ExternalHyperlink, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  absurdSize,
  MAX_DOCUMENT_XML_BYTES,
  MAX_ENTRIES,
  cleanCss,
  cssReachesOut,
  docxReadout,
  filterRelationships,
  fontFamilies,
  judgeLink,
  listEntries,
  normaliseCss,
  sniff,
  splitSelectors,
  unpackDocx,
} from './logic';
import {
  REL_TYPE,
  docxParts,
  hostileDocx as hostileFixture,
  makeDocx,
  paragraph,
  patchCentral,
  scriptsDocx,
} from './fixtures';

const HOSTILE = {
  title: 'Quarterly report',
  before: 'Plain text before the links.',
  web: 'Visit the project page',
  script: 'Click for a surprise',
  file: 'Open the share',
  end: 'The end.',
  scriptTarget: 'javascript:window.docxRan=true',
};
const SCRIPTS = [
  { text: 'Résumé — naïve café' },
  { text: 'Grüße aus Zürich, 東京 und 🎉 emoji.' },
  { text: 'שלום עולם', rtl: true },
  { text: 'مرحبا بالعالم', rtl: true },
];
const unicodeDocx = () => scriptsDocx(SCRIPTS, 'Second page.');
const hostileDocx = () => hostileFixture(HOSTILE);

async function wordDocx(): Promise<Uint8Array> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: 'Minutes', heading: HeadingLevel.HEADING_1 }),
          new Paragraph({
            children: [
              new TextRun('See '),
              new ExternalHyperlink({
                link: 'https://example.org/',
                children: [new TextRun('the site')],
              }),
            ],
          }),
        ],
      },
    ],
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}

async function rejection(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('expected a rejection');
}

describe('sniff', () => {
  it('refuses an empty file', () => {
    expect(() => sniff(new Uint8Array(0), 'blank.docx')).toThrow('blank.docx is empty.');
  });

  it('names the old binary .doc format', () => {
    const ole = new Uint8Array(512);
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(() => sniff(ole, 'old.doc')).toThrow(
      'old.doc is an older Word 97-2003 document (.doc), which this tool cannot read.',
    );
    // Word also saves a password-protected .docx in that container.
    expect(() => sniff(ole, 'locked.docx')).toThrow(
      'locked.docx is protected with a password, or is an older .doc document renamed.',
    );
  });

  it('names RTF and refuses anything that is not a zip', () => {
    expect(() => sniff(strToU8('{\\rtf1\\ansi hello}'), 'letter.doc')).toThrow(
      'letter.doc is a Rich Text (RTF) file',
    );
    expect(() => sniff(strToU8('hello'), 'notes.docx')).toThrow(
      'notes.docx is not a Word document (.docx).',
    );
    expect(() => sniff(zipSync({}), 'hollow.docx')).toThrow('hollow.docx is not a Word document');
  });

  it('lets a zip through', () => {
    expect(() => sniff(makeDocx({ body: paragraph('x') }), 'a.docx')).not.toThrow();
  });
});

describe('listEntries', () => {
  it('lists names and sizes from the central directory', () => {
    const zip = zipSync({ 'a.txt': strToU8('hello'), 'dir/b.txt': strToU8('é'.repeat(10)) });
    expect(listEntries(zip, 'x.zip').map(({ name, size }) => [name, size])).toEqual([
      ['a.txt', 5],
      ['dir/b.txt', 20],
    ]);
  });

  it('refuses a declared total over the cap before unpacking anything', () => {
    const bomb = patchCentral(makeDocx({ body: paragraph('x') }), 'word/document.xml', {
      size: 0xf0000000,
    });
    expect(() => listEntries(bomb, 'bomb.docx')).toThrow(
      'bomb.docx would unpack to more than 250 MB.',
    );
  });

  it('refuses more entries than any document has', () => {
    const many: Record<string, Uint8Array> = {};
    for (let index = 0; index <= MAX_ENTRIES; index += 1) many[`f${index}`] = new Uint8Array(0);
    expect(() => listEntries(zipSync(many, { level: 0 }), 'many.docx')).toThrow(
      'many.docx is made of more than 4,000 parts.',
    );
  });

  it('says a cut-off file is incomplete', () => {
    const whole = makeDocx({ body: paragraph('x') });
    expect(() => listEntries(whole.subarray(0, whole.length - 30), 'cut.docx')).toThrow(
      'cut.docx is incomplete or damaged',
    );
    expect(() => listEntries(whole.subarray(0, 40), 'cut.docx')).toThrow('cut.docx is incomplete');
  });
});

describe('unpackDocx', () => {
  it('unpacks a document written by a Word library and repacks it readable', async () => {
    const progress: number[] = [];
    const result = await unpackDocx(await wordDocx(), 'minutes.docx', (f) => progress.push(f));
    expect(result.pictures).toBe(0);
    expect(result.parts).toBeGreaterThan(4);
    expect(progress.at(-1)).toBe(1);
    const parts = unzipSync(result.bytes);
    const text = new TextDecoder().decode(parts['word/document.xml']);
    expect(text).toContain('Minutes');
    expect(text).toContain('the site');
  });

  it('keeps Unicode and right-to-left text byte for byte', async () => {
    const result = await unpackDocx(unicodeDocx(), 'unicode.docx');
    const text = new TextDecoder().decode(unzipSync(result.bytes)['word/document.xml']);
    for (const piece of ['Résumé — naïve café', '東京', '🎉', 'שלום עולם', 'مرحبا بالعالم']) {
      expect(text).toContain(piece);
    }
  });

  it('counts pictures in the media folder', async () => {
    const file = makeDocx({
      body: paragraph('x'),
      parts: { 'word/media/image1.png': new Uint8Array(8), 'word/media/a.jpeg': new Uint8Array(8) },
    });
    expect((await unpackDocx(file, 'pics.docx')).pictures).toBe(2);
  });

  it('refuses a zip that is not a document, and names other Office files', async () => {
    const plain = zipSync({ 'readme.txt': strToU8('hi') });
    expect(await rejection(unpackDocx(plain, 'archive.docx'))).toBe(
      'archive.docx is not a Word document (.docx).',
    );
    const sheet = makeDocx({
      body: '',
      mainType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
    });
    expect(await rejection(unpackDocx(sheet, 'book.docx'))).toBe(
      'book.docx is a spreadsheet, not a Word document.',
    );
    const deck = makeDocx({
      body: '',
      mainType:
        'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml',
    });
    expect(await rejection(unpackDocx(deck, 'deck.docx'))).toBe(
      'deck.docx is a presentation, not a Word document.',
    );
  });

  it('names an OpenDocument text file', async () => {
    const odt = zipSync({
      mimetype: strToU8('application/vnd.oasis.opendocument.text'),
      'content.xml': strToU8('<office:document-content/>'),
    });
    expect(await rejection(unpackDocx(odt, 'letter.odt'))).toBe(
      'letter.odt is an OpenDocument text file (.odt), not a Word document. Save it as .docx in your word processor first.',
    );
  });

  it('opens a package with a part named like an object property', async () => {
    const zip = zipSync({
      ...docxParts({ body: paragraph('Still here') }),
      xxproto__: strToU8('x'),
    });
    // Same length, so the zip stays valid: rename the part in its local and central headers.
    const from = strToU8('xxproto__');
    for (let at = 0; at + from.length <= zip.length; at += 1) {
      if (from.every((byte, index) => zip[at + index] === byte)) zip.set(strToU8('__proto__'), at);
    }
    const result = await unpackDocx(zip, 'proto.docx');
    const parts = unzipSync(result.bytes);
    expect(new TextDecoder().decode(parts['word/document.xml'])).toContain('Still here');
  });

  it('refuses a package whose main part is missing', async () => {
    const parts = docxParts({ body: paragraph('x') });
    delete parts['word/document.xml'];
    expect(await rejection(unpackDocx(zipSync(parts), 'gone.docx'))).toBe(
      'gone.docx is not a Word document (.docx).',
    );
  });

  it('stops a zip bomb whose header understates what it unpacks to', async () => {
    // 64 MB of zeros, compressed to a few kilobytes, declared as 1 KB.
    const parts = docxParts({ body: paragraph('x') });
    parts['word/media/bomb.bin'] = new Uint8Array(64 * 1024 * 1024);
    const bomb = patchCentral(zipSync(parts, { level: 9 }), 'word/media/bomb.bin', {
      size: 1024,
    });
    expect(bomb.length).toBeLessThan(200_000);
    const started = Date.now();
    expect(await rejection(unpackDocx(bomb, 'bomb.docx'))).toBe(
      'bomb.docx is damaged and cannot be read.',
    );
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('refuses a main part that declares 2 GB before unpacking any of it', async () => {
    const zip = patchCentral(makeDocx({ body: paragraph('x') }), 'word/document.xml', {
      size: 0x7fffffff,
    });
    const started = Date.now();
    expect(await rejection(unpackDocx(zip, 'spaces.docx'))).toBe(
      'spaces.docx would unpack to more than 250 MB. That is far more than a Word document needs, so it is refused before it can exhaust the browser.',
    );
    expect(Date.now() - started).toBeLessThan(200);
  });

  it('keeps a zip inside the document as bytes, without unpacking it', async () => {
    const inner = zipSync({ 'zeros.bin': new Uint8Array(32 * 1024 * 1024) }, { level: 9 });
    const parts = docxParts({ body: paragraph('Outer') });
    parts['word/embeddings/inner.zip'] = inner;
    const result = await unpackDocx(zipSync(parts), 'nested.docx');
    expect(unzipSync(result.bytes)['word/embeddings/inner.zip']).toEqual(inner);
    expect(result.unpackedBytes).toBeLessThan(1024 * 1024);
  });

  it('copes with duplicate and path-like part names', async () => {
    const parts = docxParts({ body: paragraph('First copy') });
    parts['word/documenX.xml'] = parts['word/document.xml']!;
    parts['../../../etc/passwd'] = strToU8('root');
    parts['C:\\Windows\\evil.xml'] = strToU8('x');
    const zip = zipSync(parts);
    // Same length: one more part named word/document.xml.
    const from = strToU8('word/documenX.xml');
    for (let at = 0; at + from.length <= zip.length; at += 1) {
      if (from.every((byte, index) => zip[at + index] === byte))
        zip.set(strToU8('word/document.xml'), at);
    }
    const result = await unpackDocx(zip, 'twice.docx');
    const repacked = unzipSync(result.bytes);
    expect(new TextDecoder().decode(repacked['word/document.xml'])).toContain('First copy');
    expect(repacked['../../../etc/passwd']).toEqual(strToU8('root'));
  });

  it('refuses text too large to lay out', async () => {
    const huge = 'a'.repeat(MAX_DOCUMENT_XML_BYTES);
    const file = zipSync(docxParts({ body: paragraph(huge) }), { level: 1 });
    expect(await rejection(unpackDocx(file, 'long.docx'))).toBe(
      'The text of long.docx unpacks to more than 25 MB, more than this tool can lay out in a browser tab.',
    );
  });

  it('refuses encrypted entries and a truncated file', async () => {
    const whole = makeDocx({ body: paragraph('x') });
    const locked = patchCentral(whole, 'word/document.xml', { flags: 1 });
    expect(await rejection(unpackDocx(locked, 'locked.docx'))).toBe(
      'locked.docx contains encrypted parts, which this tool cannot read.',
    );
    expect(await rejection(unpackDocx(whole.subarray(0, whole.length / 2), 'half.docx'))).toBe(
      'half.docx is incomplete or damaged: its end is missing. Download or copy it again.',
    );
  });

  it('notices data that does not match its header', async () => {
    const parts = docxParts({ body: paragraph('x') });
    const zip = zipSync(parts, { level: 0 });
    const shorter = patchCentral(zip, 'word/document.xml', {
      size: parts['word/document.xml']!.length + 5,
    });
    expect(await rejection(unpackDocx(shorter, 'odd.docx'))).toBe(
      'odd.docx is damaged and cannot be read.',
    );
  });
});

describe('filterRelationships', () => {
  it('keeps internal parts and hyperlinks, drops what lives outside the file', () => {
    const rels = [
      { id: '1', type: REL_TYPE.hyperlink, target: 'https://example.org', targetMode: 'External' },
      { id: '2', type: REL_TYPE.image, target: 'media/image1.png' },
      {
        id: '3',
        type: REL_TYPE.image,
        target: 'https://tracker.invalid/x.png',
        targetMode: 'External',
      },
      { id: '4', type: REL_TYPE.template, target: 'file:///C:/t.dotm', targetMode: 'external' },
      { id: '5', type: REL_TYPE.image, target: '\\\\server\\share\\x.png' },
      { id: '6', type: REL_TYPE.altChunk, target: 'chunk.htm' },
    ];
    const result = filterRelationships(rels);
    expect(result.kept.map((rel) => rel.id)).toEqual(['1', '2']);
    expect(result.remote).toBe(3);
    expect(result.altChunks).toBe(1);
  });

  it('handles an empty list', () => {
    expect(filterRelationships([])).toEqual({ kept: [], remote: 0, altChunks: 0 });
  });
});

describe('judgeLink', () => {
  it('keeps web and email addresses, normalised', () => {
    expect(judgeLink('https://example.org/a b')).toEqual({
      kind: 'web',
      href: 'https://example.org/a%20b',
    });
    expect(judgeLink('  HTTP://Example.org  ')).toEqual({
      kind: 'web',
      href: 'http://example.org/',
    });
    expect(judgeLink('mailto:ana@example.org')).toEqual({
      kind: 'mail',
      href: 'mailto:ana@example.org',
    });
    expect(judgeLink('https://bücher.example/')).toMatchObject({ kind: 'web' });
  });

  it('keeps jumps within the document', () => {
    expect(judgeLink('#_Toc123')).toEqual({ kind: 'anchor' });
    expect(judgeLink('#')).toEqual({ kind: 'blocked' });
  });

  it('blocks script, files and everything else, however it is disguised', () => {
    for (const raw of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      ' java\tscript:alert(1)',
      '\u0001javascript:alert(1)',
      'java\nscript:alert(1)',
      'vbscript:msgbox',
      'data:text/html,<script>alert(1)</script>',
      'file:///etc/passwd',
      'blob:https://example.org/x',
      'ms-word:ofe|u|https://example.org/x.docx',
      'relative/page.html',
      '//example.org/protocol-relative',
      'https://',
      '',
    ]) {
      expect(judgeLink(raw), raw).toEqual({ kind: 'blocked' });
    }
  });
});

describe('CSS checks', () => {
  it('decodes escapes and comments before looking', () => {
    expect(normaliseCss('\\75 rl(x) /* c */ U\\52L')).toBe('url(x)   url');
  });

  it('accepts styles that load nothing, and data: pictures', () => {
    for (const css of [
      'color: red; font-family: "Times New Roman"',
      '.docx { background: url(data:image/png;base64,AAAA) }',
      "fill: url('#gradient')",
      'background-image: linear-gradient(red, blue)',
      '',
    ]) {
      expect(cssReachesOut(css), css).toBe(false);
      expect(cleanCss(css)).toBe(css);
    }
  });

  it('finds every way a style can load from elsewhere', () => {
    for (const css of [
      'background: url(https://tracker.invalid/x.png)',
      'background: URL( "//tracker.invalid/x.png" )',
      'background: \\75 rl(https://tracker.invalid/x.png)',
      '@import "https://tracker.invalid/a.css";',
      '@\\69mport url(a.css);',
      'background-image: image-set("x.png" 1x)',
      'background-image: -webkit-image-set(url(x.png) 1x)',
      'list-style: url(x.png',
      '@font-face { src: url(https://tracker.invalid/f.woff) }',
    ]) {
      expect(cssReachesOut(css), css).toBe(true);
    }
  });

  it('removes plain references and keeps the rest of the rules', () => {
    expect(cleanCss('p { color: red; background: url(https://t.invalid/x.png) }')).toBe(
      'p { color: red; background: none }',
    );
    expect(cleanCss('@import "x.css"; p { color: red }')).toBe(' p { color: red }');
    expect(
      cleanCss('a { background: url(data:image/gif;base64,R0) } b { background: url(x) }'),
    ).toBe('a { background: url(data:image/gif;base64,R0) } b { background: none }');
  });

  it('drops what it cannot clean without guessing', () => {
    expect(cleanCss('p { background: \\75 rl(https://t.invalid/x.png) }')).toBeNull();
    expect(cleanCss('p { background-image: image-set("x.png" 1x) }')).toBeNull();
  });
});

describe('absurdSize', () => {
  it('finds lengths no page could hold, and leaves real ones', () => {
    for (const value of ['7874020000pt', '-99999999pt', 'calc(10pt + 1e9px)', '200000%']) {
      expect(absurdSize(value), value).toBe(true);
    }
    for (const value of [
      '595.3pt',
      '-12pt',
      '0',
      'calc(72pt + 1.5em)',
      'rgb(1, 2, 3)',
      '#C00000',
    ]) {
      expect(absurdSize(value), value).toBe(false);
    }
  });

  it('handles a long run of digits without catastrophic backtracking', () => {
    const zeros = '0'.repeat(50_000);
    const started = performance.now();
    expect(absurdSize(zeros)).toBe(false);
    expect(absurdSize(`${zeros}px`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(200);
  });
});

describe('splitSelectors', () => {
  it('splits at top-level commas only', () => {
    expect(splitSelectors('.docx p, p.docx_normal')).toEqual(['.docx p', 'p.docx_normal']);
    expect(splitSelectors('a:is(b, c), [title="x,y"], d\\,e , ')).toEqual([
      'a:is(b, c)',
      '[title="x,y"]',
      'd\\,e',
    ]);
    expect(splitSelectors('')).toEqual([]);
  });

  it('reads font families, quoted or not', () => {
    expect(fontFamilies('GeistSans, "GeistSans Fallback", \'Segoe UI\', sans-serif')).toEqual([
      'geistsans',
      'geistsans fallback',
      'segoe ui',
      'sans-serif',
    ]);
  });
});

describe('docxReadout', () => {
  const base = {
    name: 'report.docx',
    size: 2048,
    pictures: 1,
    pages: 3,
    webLinks: 2,
    blockedLinks: 0,
    remote: 0,
    altChunks: 0,
    removedStyles: 0,
  };

  it('summarises the pages and always states the approximation', () => {
    const readout = docxReadout(base);
    expect(readout.summary?.text).toBe('report.docx: 3 pages shown.');
    const rows = readout.sections[0];
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      '3',
      '2 KB',
      '1',
      '2',
    ]);
    const notes = readout.sections.filter((section) => section.kind === 'note');
    expect(notes.map((note) => note.kind === 'note' && note.text)).toEqual([
      expect.stringContaining('Pages are an approximation'),
      expect.stringContaining('Not shown: comments'),
    ]);
  });

  it('says what was disabled or left out, with singular and plural', () => {
    expect(docxReadout({ ...base, pages: 1 }).summary?.text).toBe('report.docx: 1 page shown.');
    const readout = docxReadout({
      ...base,
      blockedLinks: 1,
      remote: 2,
      altChunks: 1,
      removedStyles: 3,
    });
    const texts = readout.sections.flatMap((section) =>
      section.kind === 'note' ? [section.text] : [],
    );
    expect(texts).toContain(
      '1 link that was not a web or email address (it could have run script or opened a file) was disabled. Its text is still shown.',
    );
    expect(texts.some((text) => text.startsWith('2 items the document links to outside'))).toBe(
      true,
    );
    expect(texts).toContain('1 embedded web page inside the document was not shown.');
    expect(texts).toContain('3 styles that pointed outside the file were removed.');
  });
});

describe('the hostile fixture', () => {
  it('unpacks: the checks that matter happen when it is drawn', async () => {
    const result = await unpackDocx(hostileDocx(), 'hostile.docx');
    expect(Object.keys(unzipSync(result.bytes))).toContain('word/chunk.htm');
  });
});
