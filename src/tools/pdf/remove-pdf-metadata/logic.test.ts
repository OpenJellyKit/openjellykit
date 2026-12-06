import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFStream, PDFString } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { findMetadata, removeMetadata, summarize } from './logic';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const TITLE = 'Rapport annuel: Ünïcødé 中文 العربية 🎉';

/** A PDF with every kind of metadata the tool removes, plus a link and a bookmark-free outline. */
async function makeTagged(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(TITLE);
  pdf.setAuthor('Jane Q. Writer');
  pdf.setSubject('Quarterly figures');
  pdf.setKeywords(['budget', 'secret']);
  pdf.setCreator('Word Processor 12');
  pdf.setProducer('PDF Maker 3');
  const { context } = pdf;
  const page = pdf.addPage([612, 792]);
  pdf.addPage([300, 400]);
  const xmp = context.stream('<x:xmpmeta xmlns:x="adobe:ns:meta/">author</x:xmpmeta>', {
    Type: 'Metadata',
    Subtype: 'XML',
  });
  pdf.catalog.set(PDFName.of('Metadata'), context.register(xmp));
  const pageXmp = context.stream('<x:xmpmeta>page</x:xmpmeta>', { Type: 'Metadata' });
  page.node.set(PDFName.of('Metadata'), context.register(pageXmp));
  page.node.set(PDFName.of('PieceInfo'), context.obj({ Illustrator: { Private: 'layers' } }));
  page.node.set(PDFName.of('LastModified'), PDFString.of('D:20240101120000Z'));
  context.trailerInfo.ID = context.obj([
    PDFHexString.of('00112233445566778899AABBCCDDEEFF'),
    PDFHexString.of('00112233445566778899AABBCCDDEEFF'),
  ]);
  context.register(context.obj({ Leftover: PDFString.of('old draft') }));
  return pdf.save();
}

/** Every object in a saved file, as text, object streams unpacked. */
async function dump(data: Uint8Array) {
  const document = await PDFDocument.load(data, { updateMetadata: false });
  const text = document.context
    .enumerateIndirectObjects()
    .map(([, object]) =>
      object instanceof PDFStream
        ? `${object.dict.toString()} ${object.getContentsString()}`
        : object.toString(),
    )
    .join('\n');
  return { document, text };
}

describe('findMetadata', () => {
  it('finds every kind of metadata without changing anything', async () => {
    const findings = await findMetadata(await makeTagged());
    expect(findings.infoFields).toEqual(
      expect.arrayContaining(['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer']),
    );
    expect(findings.xmpPackets).toBe(2);
    expect(findings.documentId).toBe(true);
    expect(findings.privateData).toBe(2);
    expect(findings.unreferenced).toBe(1);
  });

  it('finds nothing in a file without metadata', async () => {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    pdf.addPage();
    const findings = await findMetadata(await pdf.save());
    expect(findings).toEqual({
      infoFields: [],
      xmpPackets: 0,
      documentId: false,
      privateData: 0,
      unreferenced: 0,
    });
    expect(summarize(findings)).toBe('No metadata found');
  });

  it('summarizes in one line', () => {
    expect(
      summarize({
        infoFields: ['Title', 'Author'],
        xmpPackets: 1,
        documentId: true,
        privateData: 3,
        unreferenced: 1,
      }),
    ).toBe(
      'Found: 2 info fields, 1 XMP packet, document ID, 3 app data entries, 1 leftover object',
    );
  });

  it('refuses something that is not a PDF', async () => {
    await expect(findMetadata(new TextEncoder().encode('not a pdf'))).rejects.toThrow(/PDF/);
  });
});

describe('removeMetadata', () => {
  it('removes the info dictionary, XMP, document ID, app data and leftovers', async () => {
    const result = await removeMetadata(await makeTagged(), 'Report.PDF');
    expect(result.name).toBe('Report-clean.pdf');
    expect(result.findings.xmpPackets).toBe(2);

    const { document, text } = await dump(result.data);
    expect(document.context.trailerInfo.Info).toBeUndefined();
    expect(document.context.trailerInfo.ID).toBeUndefined();
    expect(document.catalog.has(PDFName.of('Metadata'))).toBe(false);
    for (const word of [
      'Jane',
      'xmpmeta',
      'PieceInfo',
      'LastModified',
      'Leftover',
      'Producer',
      'Metadata',
    ]) {
      expect(text).not.toContain(word);
    }
    // The title was stored as UTF-16 hex; neither form may survive.
    expect(text).not.toContain(PDFHexString.fromText(TITLE).asString());
    expect(document.getTitle()).toBeUndefined();
  });

  it('keeps the pages, their sizes and their content', async () => {
    const source = await PDFDocument.create({ updateMetadata: false });
    source.setAuthor('Someone');
    const font = await source.embedFont('Helvetica');
    source.addPage([500, 300]).drawText('Hello 123', { font, x: 20, y: 20 });
    source.addPage([200, 200]);
    const result = await removeMetadata(await source.save(), 'a.pdf');
    const { document } = await dump(result.data);
    expect(document.getPages().map((page) => [page.getWidth(), page.getHeight()])).toEqual([
      [500, 300],
      [200, 200],
    ]);
    const resources = document.getPage(0).node.Resources();
    expect(resources?.lookup(PDFName.of('Font'), PDFDict).keys()).toHaveLength(1);
    expect(document.getAuthor()).toBeUndefined();
  });

  it('handles a file with nothing to remove, and a large one', async () => {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    for (let index = 0; index < 1500; index += 1) pdf.addPage([100, 100]);
    const result = await removeMetadata(await pdf.save(), 'many.pdf');
    expect(result.findings.infoFields).toEqual([]);
    const { document } = await dump(result.data);
    expect(document.getPageCount()).toBe(1500);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      removeMetadata(await makeTagged(), 'a.pdf', { signal: controller.signal }),
    ).rejects.toThrow();
  });
});
