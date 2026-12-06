import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { PdfInspection } from '@/engines/pdf-inspect';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { buildReadout, encryptionLabel, inspectStructure, pageSizeLabel } from './logic';

function rows(readout: Readout, title: string): Record<string, string> {
  const section = readout.sections.find(
    (item): item is Extract<ReadoutSection, { kind: 'rows' }> =>
      item.kind === 'rows' && item.title === title,
  );
  return Object.fromEntries(section?.rows.map((row) => [row.label, row.value]) ?? []);
}

function tables(readout: Readout): Record<string, string[][]> {
  return Object.fromEntries(
    readout.sections.flatMap((item) =>
      item.kind === 'table' && item.title ? [[item.title, item.rows]] : [],
    ),
  );
}

function stats(readout: Readout): string[] {
  const section = readout.sections.find((item) => item.kind === 'stats');
  return section?.kind === 'stats' ? section.stats.map((stat) => stat.value) : [];
}

describe('labels', () => {
  it('converts points to millimetres and inches', () => {
    expect(pageSizeLabel(595.28, 841.89)).toBe('210 × 297 mm (8.27 × 11.69 in)');
    expect(pageSizeLabel(612, 792)).toBe('216 × 279 mm (8.50 × 11.00 in)');
    expect(pageSizeLabel(0, 0)).toBe('0 × 0 mm (0.00 × 0.00 in)');
    expect(pageSizeLabel(14_400, 14_400)).toBe('5080 × 5080 mm (200.00 × 200.00 in)');
  });

  it('names encryption methods', () => {
    expect(encryptionLabel(null)).toBe('None');
    const base = {
      filter: 'Standard',
      version: 4,
      revision: 4,
      keyBits: 128,
      permissions: null,
      encryptsMetadata: true,
    };
    expect(encryptionLabel({ ...base, method: 'aes' })).toBe('AES, 128-bit key');
    expect(encryptionLabel({ ...base, method: 'rc4', keyBits: 40 })).toBe('RC4, 40-bit key');
    expect(encryptionLabel({ ...base, method: 'unknown', keyBits: null })).toBe(
      'Encrypted (method not recognised)',
    );
  });
});

/** A file with a language, a PDF/A claim and an attachment, marked as encrypted. */
async function encryptedPdf(
  parts: {
    lang?: boolean;
    xmp?: boolean;
    clearXmp?: boolean;
    info?: Record<string, string>;
    v?: number;
    xmpText?: string;
  } = {},
): Promise<Uint8Array> {
  const { lang = true, xmp: withXmp = true, clearXmp = false, info, v = 4, xmpText } = parts;
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.addPage();
  const { context } = doc;
  if (lang) doc.catalog.set(PDFName.of('Lang'), PDFString.of('en-GB'));
  const xmp =
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
    '<rdf:Description xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" pdfaid:part="2" pdfaid:conformance="B"/>' +
    '</rdf:RDF></x:xmpmeta>';
  if (withXmp) {
    doc.catalog.set(
      PDFName.of('Metadata'),
      context.register(context.stream(xmpText ?? xmp, { Type: 'Metadata', Subtype: 'XML' })),
    );
  }
  await doc.attach(new Uint8Array(11), 'data.txt');
  if (info) {
    const entries = Object.entries(info).map(([key, value]) => [key, PDFString.of(value)]);
    context.trailerInfo.Info = context.register(context.obj(Object.fromEntries(entries)));
  }
  context.trailerInfo.Encrypt = context.register(
    context.obj({
      Filter: 'Standard',
      V: v,
      R: v >= 4 ? 4 : 3,
      Length: 128,
      P: -3904,
      ...(clearXmp && { EncryptMetadata: false }),
    }),
  );
  return doc.save({ useObjectStreams: false });
}

describe('inspectStructure on real files', () => {
  it('says a value an encrypted file does not set is absent, not unreadable', async () => {
    const readout = await inspectStructure(await encryptedPdf({ lang: false, xmp: false }));
    expect(rows(readout, 'Structure').Language).toBe('Not set');
    expect(rows(readout, 'Standards claimed')['PDF/A']).toBe('None claimed');
  });

  it('reads the claims of an encrypted file whose XMP is left in clear text', async () => {
    const readout = await inspectStructure(await encryptedPdf({ clearXmp: true }));
    expect(rows(readout, 'Structure').Language).toBe('Cannot be read: encrypted');
    expect(Object.values(rows(readout, 'Standards claimed'))).toContain('PDF/A-2b');
  });

  it('says a PDF/X claim in the Info dictionary of an encrypted file cannot be read', async () => {
    const readout = await inspectStructure(
      await encryptedPdf({ xmp: false, info: { GTS_PDFXVersion: 'PDF/X-1:2001', Title: 'Q3' } }),
    );
    expect(rows(readout, 'Standards claimed')['PDF/X']).toBe('Cannot be read: encrypted');
    expect(rows(readout, 'Document').Title).toBe('Cannot be read: encrypted');
    expect(rows(readout, 'Document').Author).toBeUndefined();
  });

  it('does not take /EncryptMetadata false on trust', async () => {
    // Not XMP: the stream is ciphertext whatever the flag says.
    const garbled = await inspectStructure(
      await encryptedPdf({ clearXmp: true, xmpText: '\u00e9\u0001\u00ff\u0010' }),
    );
    expect(rows(garbled, 'Standards claimed')['PDF/A']).toBe('Cannot be read: encrypted');
    // RC4 (/V 2) defines no such flag: the XMP is ciphertext.
    const rc4 = await inspectStructure(await encryptedPdf({ clearXmp: true, v: 2 }));
    expect(rows(rc4, 'Standards claimed')['PDF/A']).toBe('Cannot be read: encrypted');
  });

  it('says what encryption hides instead of reporting it absent', async () => {
    const readout = await inspectStructure(await encryptedPdf());
    expect(rows(readout, 'Structure').Language).toBe('Cannot be read: encrypted');
    expect(rows(readout, 'Standards claimed')['PDF/A']).toBe('Cannot be read: encrypted');
    expect(tables(readout)['Attached files']?.[0]?.[0]).toBe('Cannot be read: encrypted');
  });

  it('reports a document with text, an attachment, bookmarks, a form and a script', async () => {
    const doc = await PDFDocument.create();
    doc.setTitle('Quarterly report — Q3 📈');
    doc.setAuthor('Søren');
    doc.setCreator('Writer');
    doc.setProducer('Exporter 2.1');
    const font = await doc.embedFont(StandardFonts.Helvetica);
    doc.addPage([595.28, 841.89]).drawText('Hello', { font });
    doc.addPage([595.28, 841.89]);
    await doc.attach(new TextEncoder().encode('id,value\n'), 'data.csv', { mimeType: 'text/csv' });
    const { catalog, context } = doc;
    const item = context.register(context.obj({ Title: PDFString.of('Intro') }));
    catalog.set(PDFName.of('Outlines'), context.obj({ First: item, Last: item, Count: 1 }));
    catalog.set(
      PDFName.of('AcroForm'),
      context.obj({ Fields: [context.obj({ T: PDFString.of('name') })] }),
    );
    catalog.set(
      PDFName.of('OpenAction'),
      context.obj({ S: 'JavaScript', JS: PDFString.of('app.alert(1)') }),
    );
    doc
      .getPages()[1]
      ?.node.set(PDFName.of('Annots'), context.obj([context.obj({ Subtype: 'Link' })]));

    const readout = await inspectStructure(await doc.save());
    expect(readout.summary).toEqual({ tone: 'info', text: 'PDF 1.7, 2 pages.' });
    expect(stats(readout)).toEqual(['1.7', '2', '1', '0']);
    expect(rows(readout, 'Document')).toMatchObject({
      Title: 'Quarterly report — Q3 📈',
      Author: 'Søren',
      'Created with': 'Writer',
      'Produced by': 'Exporter 2.1',
      'Page size': '210 × 297 mm (8.27 × 11.69 in)',
    });
    expect(rows(readout, 'Security')).toMatchObject({
      Encryption: 'None',
      'Document JavaScript': 'Yes: runs when the file opens or on document events',
      'Saved revisions': '1',
    });
    expect(rows(readout, 'Structure')).toEqual({
      'Tagged for accessibility': 'No',
      Language: 'Not set',
      Bookmarks: '1',
      'Form fields': '1',
      Annotations: '1',
      'Attached files': '1',
      'Fast web view': 'No',
    });
    expect(rows(readout, 'Fonts')).toEqual({
      Embedded: '0',
      'Standard, not embedded': '1',
      'Not embedded': '0',
    });
    expect(rows(readout, 'Color')).toEqual({ 'Image color': 'None', 'Output intent': 'None' });
    expect(tables(readout)['Attached files']).toEqual([['data.csv', '9 B', 'Document']]);
    expect(tables(readout)['Annotations by type']).toEqual([['Link', '1']]);
  });

  it('summarises mixed page sizes', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    doc.addPage([612, 792]);
    doc.addPage([595.28, 841.89]);
    const readout = await inspectStructure(await doc.save());
    const section = readout.sections.find(
      (item) => item.kind === 'rows' && item.title === 'Document',
    );
    const size =
      section?.kind === 'rows' ? section.rows.find((row) => row.label === 'Page size') : undefined;
    expect(size?.value).toBe('2 different page sizes');
    expect(size?.hint).toBe(
      '216 × 279 mm (8.50 × 11.00 in): 2 pages, 210 × 297 mm (8.27 × 11.69 in): 1 page',
    );
  });

  it('does not call a structure tree without MarkInfo "marked"', async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    doc.catalog.set(
      PDFName.of('StructTreeRoot'),
      doc.context.register(doc.context.obj({ Type: 'StructTreeRoot' })),
    );
    const readout = await inspectStructure(await doc.save());
    expect(rows(readout, 'Structure')['Tagged for accessibility']).toBe(
      'Structure tree, but not marked as tagged',
    );
  });

  it('rejects a file that is not a PDF', async () => {
    await expect(inspectStructure(new TextEncoder().encode('%!PS-Adobe-3.0'))).rejects.toThrow(
      'This file is not a PDF.',
    );
  });
});

describe('buildReadout', () => {
  const header: PdfInspection['header'] = {
    version: '1.6',
    headerOffset: 0,
    byteLength: 5 * 1024 * 1024,
    linearization: { declaredLength: 1, matchesFile: false, pageCount: 1 },
    revisions: 3,
    encryption: {
      filter: 'Standard',
      version: 5,
      revision: 6,
      method: 'aes',
      keyBits: 256,
      permissions: null,
      encryptsMetadata: true,
    },
  };

  it('gives what it can for an encrypted file it cannot parse', () => {
    const readout = buildReadout({
      header,
      encrypted: true,
      version: '1.6',
      document: null,
      resources: null,
    });
    expect(readout.summary).toEqual({
      tone: 'warn',
      text: 'PDF 1.6, encrypted. Its contents cannot be read without the password.',
    });
    expect(rows(readout, 'Security')).toEqual({
      Encryption: 'AES, 256-bit key',
      'File size': '5 MB',
    });
  });

  it('reports revisions, stale linearization, claims, XFA and missing fonts', () => {
    const readout = buildReadout({
      header,
      encrypted: true,
      version: '1.7',
      document: {
        catalogVersion: '1.7',
        pageCount: 1,
        pageSizes: [{ width: 612, height: 792, count: 1 }],
        tagged: true,
        structureTree: false,
        suspectTags: false,
        language: 'fr',
        title: null,
        author: null,
        creator: null,
        producer: null,
        outlineItems: 0,
        formFields: 4,
        xfa: true,
        javascript: false,
        embeddedFiles: [{ name: null, size: null, page: 2 }],
        outputIntents: [{ subtype: 'GTS_PDFX', condition: 'FOGRA39', profile: null }],
        claims: { pdfa: '1b', pdfua: null, pdfx: 'PDF/X-1a:2001' },
        hasXmp: true,
      },
      resources: {
        fonts: [
          {
            resourceName: 'F1',
            baseFont: 'Arial',
            subtype: 'TrueType',
            descendantSubtype: null,
            encoding: null,
            fontFile: null,
            embedded: false,
            subset: false,
            standard14: false,
            toUnicode: false,
            pages: [1],
          },
        ],
        images: [],
        colorSpaces: [],
        annotations: [],
        truncated: true,
      },
    });
    expect(rows(readout, 'Security')['Saved revisions']).toBe('3');
    expect(rows(readout, 'Structure')).toMatchObject({
      'Tagged for accessibility': 'Marked, but no structure tree',
      Language: 'fr',
      'Fast web view': 'No (changed after linearizing)',
    });
    expect(rows(readout, 'Fonts')['Not embedded']).toBe('1');
    expect(rows(readout, 'Color')['Output intent']).toBe('FOGRA39');
    expect(rows(readout, 'Standards claimed')).toEqual({
      'PDF/A': 'PDF/A-1b',
      'PDF/X': 'PDF/X-1a:2001',
      'PDF/UA': 'None claimed',
    });
    expect(tables(readout)['Attached files']).toEqual([
      ['Cannot be read: encrypted', '?', 'Page 2'],
    ]);
    const notes = readout.sections.flatMap((item) => (item.kind === 'note' ? [item.text] : []));
    expect(notes.some((text) => text.includes('stopped early'))).toBe(true);
    expect(notes.some((text) => text.includes('does not validate'))).toBe(true);
  });
});
