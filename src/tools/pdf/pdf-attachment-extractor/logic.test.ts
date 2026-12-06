import { deflateSync } from 'node:zlib';
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  countAttachments,
  extractAttachments,
  outputPath,
  safeFileName,
  type Attachment,
} from './logic';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const text = (value: string) => new TextEncoder().encode(value);
const read = (attachment: Attachment) => new TextDecoder().decode(attachment.bytes);

/** Puts a file attachment note on a page, its file stored raw or Flate-compressed. */
function addNote(
  pdf: PDFDocument,
  pageIndex: number,
  name: string,
  body: Uint8Array,
  flate: boolean,
) {
  const { context } = pdf;
  const stream = flate
    ? context.stream(deflateSync(body), { Type: 'EmbeddedFile', Filter: 'FlateDecode' })
    : context.stream(body, { Type: 'EmbeddedFile' });
  const streamRef = context.register(stream);
  const spec = context.obj({ Type: 'Filespec', EF: { F: streamRef } });
  spec.set(PDFName.of('UF'), PDFHexString.fromText(name));
  const annotation = context.obj({
    Type: 'Annot',
    Subtype: 'FileAttachment',
    Rect: [0, 0, 20, 20],
    FS: context.register(spec),
  });
  pdf.getPage(pageIndex).node.addAnnot(context.register(annotation));
  return streamRef;
}

describe('extractAttachments', () => {
  it('unpacks files from the attachments panel, with their names and exact bytes', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const csv = 'id,name\n1,Zoë\n2,李雷\n';
    await pdf.attach(text(csv), 'data.csv', { mimeType: 'text/csv', description: 'Figures' });
    await pdf.attach(new Uint8Array([0, 255, 1, 254]), 'blob.bin', {
      mimeType: 'application/octet-stream',
    });
    const attachments = await extractAttachments(await pdf.save());
    expect(attachments.map((item) => item.name).sort()).toEqual(['blob.bin', 'data.csv']);
    const byName = new Map(attachments.map((item) => [item.name, item]));
    expect(read(byName.get('data.csv') as Attachment)).toBe(csv);
    expect([...(byName.get('blob.bin') as Attachment).bytes]).toEqual([0, 255, 1, 254]);
    expect(attachments.every((item) => item.page === undefined)).toBe(true);
  });

  it('unpacks file attachment notes, raw or compressed, with their page', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.addPage();
    addNote(pdf, 1, 'Отчёт 🎉.txt', text('hello'), true);
    addNote(pdf, 0, 'plain.txt', text('raw bytes'), false);
    const attachments = await extractAttachments(await pdf.save());
    expect(attachments.map((item) => [item.name, item.page, read(item)])).toEqual([
      ['plain.txt', 1, 'raw bytes'],
      ['Отчёт 🎉.txt', 2, 'hello'],
    ]);
  });

  it('finds a file once when the panel and a note share it', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    addNote(pdf, 0, 'shared.txt', text('once'), true);
    const annotation = pdf.getPage(0).node.Annots()?.lookup(0, PDFDict);
    const tree = pdf.context.obj({
      Names: [PDFString.of('shared.txt'), annotation?.get(PDFName.of('FS'))],
    });
    pdf.catalog.set(PDFName.of('Names'), pdf.context.obj({ EmbeddedFiles: tree }));
    const attachments = await extractAttachments(await pdf.save());
    expect(attachments).toHaveLength(1);
  });

  it('walks a name tree with kids, and survives one that loops', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const { context } = pdf;
    const spec = (name: string, body: string) =>
      context.register(
        context.obj({
          Type: 'Filespec',
          F: PDFString.of(name),
          EF: { F: context.register(context.stream(text(body))) },
        }),
      );
    const leafA = context.obj({ Names: [PDFString.of('a'), spec('a.txt', 'A')] });
    const leafB = context.obj({ Names: [PDFString.of('b'), spec('b.txt', 'B')] });
    const leafBRef = context.register(leafB);
    const root = context.obj({ Kids: [context.register(leafA), leafBRef] });
    // b points back to the root: a broken file must not hang the tool.
    leafB.set(PDFName.of('Kids'), context.obj([context.register(root)]));
    pdf.catalog.set(PDFName.of('Names'), context.obj({ EmbeddedFiles: root }));
    const attachments = await extractAttachments(await pdf.save());
    expect(attachments.map((item) => [item.name, read(item)])).toEqual([
      ['a.txt', 'A'],
      ['b.txt', 'B'],
    ]);
  });

  it('makes hostile and clashing names safe and unique', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    addNote(pdf, 0, '../../etc/passwd', text('1'), false);
    addNote(pdf, 0, 'C:\\Users\\me\\passwd', text('2'), false);
    addNote(pdf, 0, '', text('3'), false);
    const names = (await extractAttachments(await pdf.save())).map((item) => item.name);
    expect(names[0]).toBe('passwd');
    expect(names[1]).not.toBe('passwd');
    expect(names[1]).toMatch(/passwd/);
    expect(names[2]).toBe('attachment-3');
  });

  it('ignores a file specification that embeds nothing', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const annotation = pdf.context.obj({
      Type: 'Annot',
      Subtype: 'FileAttachment',
      Rect: [0, 0, 1, 1],
      FS: PDFString.of('elsewhere.doc'),
    });
    pdf.getPage(0).node.addAnnot(pdf.context.register(annotation));
    await expect(extractAttachments(await pdf.save())).rejects.toThrow(
      'This PDF has no attached files.',
    );
  });

  it('says so when a PDF has no attachments', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const data = await pdf.save();
    expect(await countAttachments(data)).toBe(0);
    await expect(extractAttachments(data)).rejects.toThrow('This PDF has no attached files.');
  });

  it('names a file it cannot unpack', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const { context } = pdf;
    const stream = context.register(context.stream(text('x'), { Filter: 'JBIG2Decode' }));
    const spec = context.obj({ Type: 'Filespec', F: PDFString.of('odd.bin'), EF: { F: stream } });
    pdf.catalog.set(
      PDFName.of('Names'),
      context.obj({ EmbeddedFiles: { Names: [PDFString.of('odd'), context.register(spec)] } }),
    );
    await expect(extractAttachments(await pdf.save())).rejects.toThrow(
      'The attached file “odd.bin” is stored in a way this tool cannot unpack.',
    );
  });

  it('handles a large attachment and reports progress', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const big = new Uint8Array(8 * 1024 * 1024).map((_, index) => index % 251);
    await pdf.attach(big, 'big.bin', { mimeType: 'application/octet-stream' });
    await pdf.attach(text('small'), 'small.txt', { mimeType: 'text/plain' });
    const steps: number[] = [];
    const attachments = await extractAttachments(await pdf.save(), {
      progress: (done) => steps.push(done),
    });
    expect(steps).toEqual([0, 1]);
    const found = attachments.find((item) => item.name === 'big.bin');
    expect(found?.bytes.length).toBe(big.length);
    expect(found?.bytes[1000]).toBe(1000 % 251);
    expect(await countAttachments(await pdf.save())).toBe(2);
  });

  it('stops unpacking one compressed file as soon as it passes the limit', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    addNote(pdf, 0, 'bomb.bin', new Uint8Array(4 * 1024 * 1024), true);
    await expect(
      extractAttachments(await pdf.save(), { maxUnpackedBytes: 1024 * 1024 }),
    ).rejects.toThrow('The attached files unpack to more than 1 MB');
  });

  it('stops when cancelled', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    await pdf.attach(text('x'), 'x.txt', { mimeType: 'text/plain' });
    const controller = new AbortController();
    controller.abort();
    await expect(
      extractAttachments(await pdf.save(), { signal: controller.signal }),
    ).rejects.toThrow();
  });

  it('refuses something that is not a PDF', async () => {
    await expect(extractAttachments(text('%PDF-nope'))).rejects.toThrow(/PDF/);
  });
});

describe('safeFileName and outputPath', () => {
  it('keeps ordinary names and Unicode, strips paths and forbidden characters', () => {
    expect(safeFileName('report.xlsx', 1)).toBe('report.xlsx');
    expect(safeFileName('日本語 ファイル.pdf', 1)).toBe('日本語 ファイル.pdf');
    expect(safeFileName('a<b>:c"d|e?f*.txt', 1)).toBe('a_b__c_d_e_f_.txt');
    expect(safeFileName('bad\u0000name\u001f.txt', 1)).toBe('bad_name_.txt');
    expect(safeFileName(' ..hidden. ', 1)).toBe('hidden');
    expect(safeFileName('folder/', 4)).toBe('attachment-4');
    expect(Array.from(safeFileName('🎉'.repeat(300), 1))).toHaveLength(180);
  });

  it('puts each PDF’s files in a folder of its own', () => {
    expect(outputPath('Invoice 7.pdf', 'data.csv')).toBe('Invoice 7/data.csv');
  });
});
