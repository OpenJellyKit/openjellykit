// @vitest-environment jsdom
import { readFile } from 'node:fs/promises';
import {
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
} from 'docx';
import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { composePdf, type Block } from '@/engines/pdf-compose';
import { defaultValues } from '@/lib/fields';
import {
  describeDocx,
  docxBlocks,
  docxToHtml,
  inspectDocx,
  MAX_UNPACKED_BYTES,
  pdfName,
  setupFor,
} from './logic';
import { fields, type Options } from './options';

const defaults = defaultValues(fields) as Options;
const loadFont = async (name: string) =>
  new Uint8Array(await readFile(`node_modules/pdfjs-dist/standard_fonts/${name}`));

const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC',
  ),
  (character) => character.charCodeAt(0),
);

async function sampleDocx(): Promise<Uint8Array> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: 'Annual report', heading: HeadingLevel.HEADING_1 }),
          new Paragraph({
            children: [
              new TextRun('Plain, '),
              new TextRun({ text: 'bold', bold: true }),
              new TextRun(' and '),
              new TextRun({ text: 'italic', italics: true }),
              new TextRun(' with a '),
              new ExternalHyperlink({
                link: 'https://example.com',
                children: [new TextRun('link')],
              }),
              new TextRun('. Привет, Ελλάδα.'),
            ],
          }),
          new Paragraph({ text: 'First point', bullet: { level: 0 } }),
          new Paragraph({ text: 'Second point', bullet: { level: 0 } }),
          new Table({
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Item')] }),
                  new TableCell({ children: [new Paragraph('Cost')] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Tea')] }),
                  new TableCell({ children: [new Paragraph('3')] }),
                ],
              }),
            ],
          }),
          new Paragraph({
            children: [
              new ImageRun({ type: 'png', data: PNG, transformation: { width: 40, height: 40 } }),
            ],
          }),
        ],
      },
    ],
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}

describe('docxBlocks', () => {
  it('keeps headings, styles, links, lists, tables and images', async () => {
    const { blocks, title } = await docxBlocks(await sampleDocx(), 'report.docx');
    expect(title).toBe('Annual report');
    expect(blocks.map((block) => block.type)).toEqual([
      'heading',
      'paragraph',
      'list',
      'table',
      'image',
    ]);
    const paragraph = blocks[1] as Extract<Block, { type: 'paragraph' }>;
    expect(paragraph.inlines).toContainEqual({ text: 'bold', bold: true });
    expect(paragraph.inlines).toContainEqual({ text: 'italic', italic: true });
    expect(paragraph.inlines).toContainEqual({ text: 'link', link: 'https://example.com' });
    const table = blocks[3] as Extract<Block, { type: 'table' }>;
    expect(table.rows.flat().map((cell) => cell.map((run) => run.text).join(''))).toEqual([
      'Item',
      'Cost',
      'Tea',
      '3',
    ]);
    expect(blocks[4]).toMatchObject({ type: 'image', format: 'png', pixelWidth: 1 });
  });

  it('keeps pictures out of the HTML, so a large document does not stall the page', async () => {
    // A JPEG with its size, which is all the PDF needs to embed it byte for byte.
    const jpeg = Uint8Array.from([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x02, 0x00, 0x03, 0x03, 0x01, 0x22, 0x00,
      0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xd9,
    ]);
    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({
              children: [
                new ImageRun({ type: 'png', data: PNG, transformation: { width: 40, height: 40 } }),
                new ImageRun({
                  type: 'jpg',
                  data: jpeg,
                  transformation: { width: 30, height: 20 },
                }),
              ],
            }),
          ],
        },
      ],
    });
    const bytes = new Uint8Array(await Packer.toBuffer(doc));
    const { html, images } = await docxToHtml(bytes, 'pictures.docx');
    expect(html).not.toContain('data:');
    expect([...images.keys()]).toEqual(['docx-image-1', 'docx-image-2']);
    expect(html).toContain('src="docx-image-2"');
    expect([...(images.get('docx-image-2') ?? [])]).toEqual([...jpeg]);

    const { blocks } = await docxBlocks(bytes, 'pictures.docx');
    expect(blocks.map((block) => block.type)).toEqual(['image', 'image']);
    expect(blocks[1]).toMatchObject({ type: 'image', format: 'jpeg', data: jpeg, pixelWidth: 3 });
  });

  it('writes a PDF with every page numbered', async () => {
    const { blocks, title } = await docxBlocks(await sampleDocx(), 'report.docx');
    const { bytes, pages } = await composePdf(blocks, setupFor(defaults, title), { loadFont });
    expect(pages).toBe(1);
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');
  });

  it('refuses files that are not Word documents, naming them', async () => {
    await expect(docxBlocks(new TextEncoder().encode('hello'), 'notes.docx')).rejects.toThrow(
      'notes.docx is not a Word document (.docx). Older .doc files must be saved as .docx first.',
    );
    // An old .doc, or a password-protected .docx, is an OLE file, not a zip.
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
    await expect(docxBlocks(ole, 'old.doc')).rejects.toThrow('old.doc is not a Word document');
    // Named .docx, it is a protected Word document: say so, not that it is no Word document.
    await expect(docxBlocks(ole, 'Locked.DOCX')).rejects.toThrow(
      'Locked.DOCX could not be read. It may be password protected or damaged; remove the password in Word and try again.',
    );
    // A zip that is not a Word document.
    const zip = zipSync({ 'readme.txt': new TextEncoder().encode('x') });
    await expect(docxBlocks(zip, 'archive.docx')).rejects.toThrow('archive.docx is not');
  });

  it('refuses a file that would unpack to more than the tab can hold, before reading it', async () => {
    const zip = zipSync({ 'word/document.xml': new TextEncoder().encode('<w:document/>') });
    // Claim a 2 GB document.xml in the central directory, as a zip bomb does.
    const at = zip.findLastIndex(
      (_, index) =>
        zip[index] === 0x50 &&
        zip[index + 1] === 0x4b &&
        zip[index + 2] === 0x01 &&
        zip[index + 3] === 0x02,
    );
    new DataView(zip.buffer, zip.byteOffset).setUint32(at + 24, 0x7fffffff, true);
    await expect(inspectDocx(zip, 'bomb.docx')).rejects.toThrow(
      'bomb.docx unpacks to more than 500 MB, too much to read in a browser tab.',
    );
    expect(MAX_UNPACKED_BYTES).toBe(500 * 1024 * 1024);
    await expect(inspectDocx(await sampleDocx(), 'report.docx')).resolves.toBeDefined();
  });

  it('refuses a document with nothing in it', async () => {
    const empty = new Uint8Array(
      await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph('')] }] })),
    );
    await expect(docxBlocks(empty, 'blank.docx')).rejects.toThrow(
      'blank.docx has no text or images to put in a PDF.',
    );
  });
});

describe('inspectDocx', () => {
  it('counts images and the drawings that will be left out', async () => {
    const summary = await inspectDocx(await sampleDocx(), 'report.docx');
    expect(summary).toEqual({ images: 1, drawings: 0 });
    expect(describeDocx(summary)).toBe('1 image');
    const zip = zipSync({
      'word/document.xml': new Uint8Array(1),
      'word/media/image1.png': new Uint8Array(1),
      'word/media/image2.EMF': new Uint8Array(1),
      'word/media/image3.wmf': new Uint8Array(1),
    });
    const withDrawings = await inspectDocx(zip, 'x.docx');
    expect(withDrawings).toEqual({ images: 3, drawings: 2 });
    expect(describeDocx(withDrawings)).toBe(
      '3 images, 2 in a format that will be left out (EMF or WMF)',
    );
    expect(describeDocx({ images: 0, drawings: 0 })).toBeUndefined();
  });
});

describe('setupFor and pdfName', () => {
  it('numbers pages by default and names the PDF after the document', () => {
    expect(setupFor(defaults).footer).toBe('Page {page} of {pages}');
    expect(setupFor({ ...defaults, pageNumbers: 'none' }).footer).toBeUndefined();
    expect(setupFor({ ...defaults, paper: 'letter' }).width).toBe(612);
    expect(pdfName('Q3 report.final.docx')).toBe('Q3 report.final.pdf');
  });
});
