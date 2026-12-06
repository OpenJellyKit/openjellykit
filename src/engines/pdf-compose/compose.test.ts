import { readFile } from 'node:fs/promises';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  composePdf,
  dataUrlBytes,
  facesUsed,
  orientationMatrix,
  outlineTree,
  sniffFont,
  type Block,
  type PageSetup,
} from './index';

const FONT_DIR = 'node_modules/pdfjs-dist/standard_fonts/';
const loads: string[] = [];
const loadFont = async (name: string) => {
  loads.push(name);
  return new Uint8Array(await readFile(`${FONT_DIR}${name}`));
};

const A4: PageSetup = {
  width: 595.28,
  height: 841.89,
  margins: { top: 56, right: 56, bottom: 56, left: 56 },
  fontSize: 11,
  lineHeight: 1.4,
};

async function textOf(bytes: Uint8Array): Promise<string[]> {
  // eslint-disable-next-line no-restricted-syntax -- Node cannot start the vendor loader's browser worker.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
  const pages: string[] = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const content = await (await pdf.getPage(number)).getTextContent();
    pages.push(
      content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join('')
        .replace(/\s+/g, ' '),
    );
  }
  return pages;
}

// A 1 × 1 white PNG and a 2 × 1 JPEG, written out byte for byte.
const PNG = dataUrlBytes(
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC',
) as Uint8Array;

const mixed: Block[] = [
  { type: 'heading', level: 1, inlines: [{ text: 'Report' }] },
  {
    type: 'paragraph',
    inlines: [
      { text: 'Plain, ' },
      { text: 'bold', bold: true },
      { text: ' and a ' },
      { text: 'link', link: 'https://example.com/ünï' },
      { text: '.' },
    ],
  },
  { type: 'heading', level: 2, inlines: [{ text: 'Languages' }] },
  { type: 'paragraph', inlines: [{ text: 'Ελληνικά, Русский, Łódź, naïve café' }] },
  { type: 'code', text: 'const answer = 42;' },
  {
    type: 'table',
    header: [[{ text: 'Name' }], [{ text: 'Qty' }]],
    rows: [[[{ text: 'Pens' }], [{ text: '12' }]]],
    align: ['left', 'right'],
  },
  { type: 'image', data: PNG, format: 'png', pixelWidth: 1, pixelHeight: 1, alt: 'dot' },
];

describe('composePdf', () => {
  it('writes selectable text in Latin, Greek and Cyrillic with only the faces it uses', async () => {
    loads.length = 0;
    const { bytes, pages } = await composePdf(
      mixed,
      { ...A4, title: 'Report', author: 'Me' },
      { loadFont },
    );
    expect(pages).toBe(1);
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');
    const [text] = await textOf(bytes);
    expect(text).toContain('Report');
    expect(text).toContain('Plain, bold and a link.');
    expect(text).toContain('Ελληνικά, Русский, Łódź, naïve café');
    expect(text).toContain('const answer = 42;');
    expect(text).toContain('Pens');
    expect(loads).toEqual(['LiberationSans-Regular.ttf', 'LiberationSans-Bold.ttf']);

    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getTitle()).toBe('Report');
    expect(pdf.getAuthor()).toBe('Me');
    // A real link annotation, its address percent-encoded where it is not ASCII.
    const annots = pdf.getPage(0).node.Annots();
    expect(annots?.size()).toBe(1);
    const link = pdf.context.lookup(annots?.get(0), PDFDict);
    const action = link.lookup(PDFName.of('A'), PDFDict);
    expect(action.lookup(PDFName.of('URI'), PDFString).decodeText()).toBe(
      'https://example.com/%C3%BCn%C3%AF',
    );
    // Headings become bookmarks, nested by level.
    const outlines = pdf.catalog.lookup(PDFName.of('Outlines'), PDFDict);
    const first = outlines.lookup(PDFName.of('First'), PDFDict);
    expect(first.lookup(PDFName.of('Title'))?.toString()).toContain('FEFF');
    expect(first.lookup(PDFName.of('First'), PDFDict)).toBeInstanceOf(PDFDict);
    expect(first.lookup(PDFName.of('Dest'), PDFArray).size()).toBe(5);
    // Code that fits WinAnsi uses the standard Courier font.
    const fonts = pdf.context
      .enumerateIndirectObjects()
      .flatMap(([, object]) =>
        object instanceof PDFDict ? [object.get(PDFName.of('BaseFont'))?.toString()] : [],
      );
    expect(fonts).toContain('/Courier');
  });

  it('refuses characters no font has, naming the first few', async () => {
    const blocks: Block[] = [{ type: 'paragraph', inlines: [{ text: 'Hello 你好 🙂' }] }];
    await expect(composePdf(blocks, A4, { loadFont })).rejects.toThrow(
      'The PDF cannot contain these characters with the fonts available: 你 好 🙂',
    );
  });

  it('draws characters Liberation Sans lacks with a supplied font', async () => {
    const custom = new Uint8Array(
      await readFile('node_modules/geist/dist/fonts/geist-mono/GeistMono-Regular.ttf'),
    );
    const fontkit = (await import('@pdf-lib/fontkit')).default;
    const liberation = fontkit.create(await loadFont('LiberationSans-Regular.ttf'));
    const geist = fontkit.create(custom);
    const point = geist.characterSet.find(
      (code) =>
        code > 0x2000 &&
        code < 0xe000 &&
        /[\p{L}\p{S}]/u.test(String.fromCodePoint(code)) &&
        !liberation.hasGlyphForCodePoint(code),
    );
    expect(point).toBeDefined();
    const character = String.fromCodePoint(point as number);
    const blocks: Block[] = [{ type: 'paragraph', inlines: [{ text: `arrow ${character} here` }] }];
    await expect(composePdf(blocks, A4, { loadFont })).rejects.toThrow(character);
    const { bytes } = await composePdf(blocks, A4, { loadFont, customFont: custom });
    const [text] = await textOf(bytes);
    expect(text).toContain(`arrow ${character} here`);
  });

  it('stops before loading anything for scripts it cannot shape', async () => {
    loads.length = 0;
    const blocks: Block[] = [{ type: 'paragraph', inlines: [{ text: 'سلام and שלום' }] }];
    await expect(composePdf(blocks, A4, { loadFont })).rejects.toThrow(
      'This text includes Hebrew, Arabic, which this tool cannot lay out correctly.',
    );
    expect(loads).toEqual([]);
  });

  it('refuses font files it cannot embed', async () => {
    const blocks: Block[] = [{ type: 'paragraph', inlines: [{ text: 'x' }] }];
    const collection = new TextEncoder().encode('ttcf....');
    await expect(composePdf(blocks, A4, { loadFont, customFont: collection })).rejects.toThrow(
      'font collection',
    );
    await expect(
      composePdf(blocks, A4, { loadFont, customFont: new TextEncoder().encode('wOF2') }),
    ).rejects.toThrow('WOFF');
    await expect(
      composePdf(blocks, A4, { loadFont, customFont: new Uint8Array([0, 1, 0, 0, 9, 9]) }),
    ).rejects.toThrow('That font file could not be read. Choose a TTF or OTF font.');
    // An OpenType font whose outlines fontkit cannot read, as with GNU Unifont:
    // Liberation Sans with its glyf table relabelled as CFF.
    const unreadable = new Uint8Array(await loadFont('LiberationSans-Regular.ttf'));
    unreadable.set(new TextEncoder().encode('OTTO'), 0);
    const view = new DataView(unreadable.buffer);
    for (let entry = 0; entry < view.getUint16(4); entry += 1) {
      const at = 12 + entry * 16;
      if (new TextDecoder().decode(unreadable.subarray(at, at + 4)) === 'glyf') {
        unreadable.set(new TextEncoder().encode('CFF '), at);
      }
    }
    await expect(composePdf(blocks, A4, { loadFont, customFont: unreadable })).rejects.toThrow(
      'That font file could not be read. Choose a TTF or OTF font.',
    );
    expect(sniffFont(new TextEncoder().encode('OTTO'))).toBe('cff');
    expect(sniffFont(new Uint8Array([0, 1, 0, 0]))).toBe('truetype');
    expect(sniffFont(new Uint8Array([1, 2]))).toBeNull();
  });

  it('says plainly when the font cannot be loaded', async () => {
    const blocks: Block[] = [{ type: 'paragraph', inlines: [{ text: 'x' }] }];
    await expect(
      composePdf(blocks, A4, {
        loadFont: async () => {
          throw new TypeError('Failed to fetch');
        },
      }),
    ).rejects.toThrow('The font could not be loaded.');
  });

  it('spreads a long document over pages with numbered footers, and reports progress', async () => {
    const blocks: Block[] = Array.from({ length: 400 }, (_, index) => ({
      type: 'paragraph',
      inlines: [{ text: `Paragraph ${index + 1}. ${'Lorem ipsum dolor sit amet. '.repeat(6)}` }],
    }));
    const progress: number[] = [];
    const { bytes, pages } = await composePdf(
      blocks,
      { ...A4, footer: 'Page {page} of {pages}' },
      { loadFont, onProgress: (fraction) => progress.push(fraction) },
    );
    expect(pages).toBeGreaterThan(20);
    const text = await textOf(bytes);
    expect(text).toHaveLength(pages);
    expect(text[pages - 1]).toContain(`Page ${pages} of ${pages}`);
    expect(text.join(' ')).toContain('Paragraph 400.');
    expect(progress[progress.length - 1]).toBe(1);
    expect([...progress].sort((a, b) => a - b)).toEqual(progress);
  });

  it('honours an abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(composePdf(mixed, A4, { loadFont, signal: controller.signal })).rejects.toThrow();
  });

  it('refuses a document over the character limit before loading fonts', async () => {
    loads.length = 0;
    const blocks: Block[] = [{ type: 'paragraph', inlines: [{ text: 'x'.repeat(2_000_001) }] }];
    await expect(composePdf(blocks, A4, { loadFont })).rejects.toThrow(
      'This document is too long to lay out here: the limit is 2,000,000 characters.',
    );
    expect(loads).toEqual([]);
  });

  it('refuses damaged image data with a message', async () => {
    const blocks: Block[] = [
      {
        type: 'image',
        data: new Uint8Array([1, 2, 3]),
        format: 'png',
        pixelWidth: 10,
        pixelHeight: 10,
      },
    ];
    await expect(composePdf(blocks, A4, { loadFont })).rejects.toThrow(
      'An image could not be added because its data is damaged.',
    );
  });
});

describe('helpers', () => {
  it('maps each EXIF orientation so the picture is drawn upright', () => {
    const apply = (o: number, u: number, v: number) => {
      const [a, b, c, d, e, f] = orientationMatrix(o);
      return [a * u + c * v + e, b * u + d * v + f];
    };
    // Where the stored image's top-left corner (u 0, v 1) ends up on the page.
    expect(apply(1, 0, 1)).toEqual([0, 1]);
    expect(apply(2, 0, 1)).toEqual([1, 1]);
    expect(apply(3, 0, 1)).toEqual([1, 0]);
    expect(apply(4, 0, 1)).toEqual([0, 0]);
    expect(apply(5, 0, 1)).toEqual([0, 1]);
    expect(apply(6, 0, 1)).toEqual([1, 1]);
    expect(apply(7, 0, 1)).toEqual([1, 0]);
    expect(apply(8, 0, 1)).toEqual([0, 0]);
  });

  it('nests outline entries by level', () => {
    const tree = outlineTree([
      { title: 'A', level: 1, page: 0, y: 0 },
      { title: 'A.1', level: 2, page: 0, y: 10 },
      { title: 'A.1.a', level: 4, page: 1, y: 0 },
      { title: 'B', level: 1, page: 2, y: 0 },
      { title: 'B.1', level: 3, page: 2, y: 5 },
    ]);
    expect(tree.map((node) => node.title)).toEqual(['A', 'B']);
    expect(tree[0]?.children[0]?.children[0]?.title).toBe('A.1.a');
    expect(tree[1]?.children.map((node) => node.title)).toEqual(['B.1']);
  });

  it('knows which faces a document needs', () => {
    expect(facesUsed([{ type: 'paragraph', inlines: [{ text: 'x' }] }])).toEqual(['sans']);
    expect(
      facesUsed([
        { type: 'heading', level: 1, inlines: [{ text: 'x', italic: true }] },
        { type: 'quote', blocks: [{ type: 'paragraph', inlines: [{ text: 'y', italic: true }] }] },
      ]),
    ).toEqual(['sans', 'sans-italic', 'sans-bold-italic']);
  });

  it('reads data: URLs, base64 and percent-encoded, and nothing else', () => {
    expect(Array.from(dataUrlBytes('data:image/png;base64,AAEC') ?? [])).toEqual([0, 1, 2]);
    expect(Array.from(dataUrlBytes('data:image/svg+xml,%3Csvg%3E') ?? [])).toEqual([
      60, 115, 118, 103, 62,
    ]);
    expect(dataUrlBytes('data:text/html,<b>x</b>')).toBeNull();
    expect(dataUrlBytes('https://example.com/a.png')).toBeNull();
    expect(dataUrlBytes('data:image/png;base64,***')).toBeNull();
  });
});
