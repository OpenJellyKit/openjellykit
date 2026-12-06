// @vitest-environment jsdom
import {
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  ExternalHyperlink,
} from 'docx';
import { describe, expect, it } from 'vitest';
import { checkDocx, convertDocx, imageExtension, imageFolder } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { format: 'markdown', images: 'separate', headingStyle: 'atx', gfm: true };

// Not a decodable picture; neither Word nor the converter looks inside it.
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

async function docxBytes(children: (Paragraph | Table)[]): Promise<Uint8Array<ArrayBuffer>> {
  const doc = new Document({ sections: [{ children }] });
  const buffer = await Packer.toBuffer(doc);
  return new Uint8Array(buffer);
}

function richDocument() {
  return docxBytes([
    new Paragraph({ text: 'Field notes — Zürich 🌿', heading: HeadingLevel.HEADING_1 }),
    new Paragraph({
      children: [
        new TextRun('The survey found '),
        new TextRun({ text: '42 species', bold: true }),
        new TextRun(' and '),
        new TextRun({ text: 'one surprise', italics: true }),
        new TextRun('. See '),
        new ExternalHyperlink({
          link: 'https://example.org/survey',
          children: [new TextRun('the report')],
        }),
        new TextRun('.'),
      ],
    }),
    new Paragraph({ text: 'Method', heading: HeadingLevel.HEADING_2 }),
    new Paragraph({ text: 'Walk the transect', bullet: { level: 0 } }),
    new Paragraph({ text: 'Count at dawn', bullet: { level: 1 } }),
    new Paragraph({ text: 'Record | everything', bullet: { level: 0 } }),
    new Table({
      rows: [
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph('Species')] }),
            new TableCell({ children: [new Paragraph('Count')] }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph('Wren')] }),
            new TableCell({ children: [new Paragraph('7')] }),
          ],
        }),
      ],
    }),
    new Paragraph({
      children: [
        new ImageRun({
          type: 'png',
          data: PNG,
          transformation: { width: 10, height: 10 },
          altText: { name: 'map', description: 'Map', title: 'Map' },
        }),
      ],
    }),
    new Paragraph({ children: [new TextRun({ text: 'old plan', strike: true })] }),
  ]);
}

describe('convertDocx', () => {
  it('converts headings, emphasis, links, nested lists, tables and pictures', async () => {
    const files = await convertDocx(await richDocument(), 'Field Notes.docx', base);
    expect(files.map((file) => file.name)).toEqual([
      'Field Notes.md',
      'Field Notes-images/image-1.png',
    ]);
    const markdown = await files[0]?.blob.text();
    expect(markdown).toBe(
      [
        '# Field notes — Zürich 🌿',
        '',
        'The survey found **42 species** and *one surprise*. See [the report](https://example.org/survey).',
        '',
        '## Method',
        '',
        '- Walk the transect',
        '  - Count at dawn',
        '- Record | everything',
        '',
        '| Species | Count |',
        '| --- | --- |',
        '| Wren | 7 |',
        '',
        '![Map](Field%20Notes-images/image-1.png)',
        '',
        '~~old plan~~',
        '',
      ].join('\n'),
    );
    expect(files[0]?.blob.type).toBe('text/markdown');
    const image = files[1];
    expect(image?.blob.type).toBe('image/png');
    expect(new Uint8Array(await (image?.blob.arrayBuffer() ?? new ArrayBuffer(0)))).toEqual(PNG);
  });

  it('leaves pictures out when asked', async () => {
    const files = await convertDocx(await richDocument(), 'notes.docx', {
      ...base,
      images: 'omit',
    });
    expect(files).toHaveLength(1);
    expect(await files[0]?.blob.text()).not.toContain('![');
  });

  it('honours the heading style and keeps tables as HTML without GFM', async () => {
    const files = await convertDocx(await richDocument(), 'notes.docx', {
      ...base,
      headingStyle: 'setext',
      gfm: false,
    });
    const markdown = (await files[0]?.blob.text()) ?? '';
    expect(markdown.startsWith('Field notes — Zürich 🌿\n===')).toBe(true);
    expect(markdown).toContain('<table>');
  });

  it('writes a complete, clean HTML page with the first heading as its title', async () => {
    const files = await convertDocx(await richDocument(), 'notes.docx', {
      ...base,
      format: 'html',
    });
    expect(files.map((file) => file.name)).toEqual(['notes.html', 'notes-images/image-1.png']);
    const html = (await files[0]?.blob.text()) ?? '';
    expect(html).toMatch(/^<!doctype html>/i);
    expect(html).toContain('<title>Field notes — Zürich 🌿</title>');
    expect(html).toContain('<strong>42 species</strong>');
    expect(html).toContain('src="notes-images/image-1.png"');
    expect(files[0]?.blob.type).toBe('text/html');
  });

  it('maps the Title style to a top heading', async () => {
    const bytes = await docxBytes([
      new Paragraph({ text: 'Annual review', heading: HeadingLevel.TITLE }),
      new Paragraph('Body'),
    ]);
    const files = await convertDocx(bytes, 'r.docx', base);
    expect(await files[0]?.blob.text()).toBe('# Annual review\n\nBody\n');
  });

  it('refuses an empty document, a legacy .doc, a non-docx and a damaged zip', async () => {
    await expect(convertDocx(await docxBytes([]), 'e.docx', base)).rejects.toThrow(s.empty);
    const legacy = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await expect(convertDocx(legacy, 'old.doc', base)).rejects.toThrow(s.legacyDoc);
    await expect(convertDocx(new TextEncoder().encode('hello'), 'x.docx', base)).rejects.toThrow(
      s.notDocx,
    );
    const damaged = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Array<number>(60).fill(7)]);
    await expect(convertDocx(damaged, 'bad.docx', base)).rejects.toThrow(s.unreadable);
    await expect(convertDocx(new Uint8Array(0), 'zero.docx', base)).rejects.toThrow(s.notDocx);
  });

  it('converts a long document', async () => {
    const paragraphs = Array.from({ length: 1500 }, (_, i) => new Paragraph(`Line ${i}`));
    const files = await convertDocx(await docxBytes(paragraphs), 'long.docx', base);
    const markdown = (await files[0]?.blob.text()) ?? '';
    expect(markdown.trimEnd().split('\n\n')).toHaveLength(1500);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      convertDocx(await richDocument(), 'a.docx', base, controller.signal),
    ).rejects.toThrow();
  });
});

describe('helpers', () => {
  it('names image files and folders', () => {
    expect(imageExtension('image/jpeg')).toBe('jpg');
    expect(imageExtension('IMAGE/PNG')).toBe('png');
    expect(imageExtension('image/x-emf')).toBe('emf');
    expect(imageExtension('application/weird')).toBe('bin');
    expect(imageFolder('Q3 report.final.docx')).toBe('Q3 report.final-images');
    expect(imageFolder('.docx')).toBe('.docx-images');
  });

  it('recognises a docx by its zip signature', () => {
    expect(() => checkDocx(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).not.toThrow();
    expect(() => checkDocx(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toThrow(s.notDocx);
  });
});
