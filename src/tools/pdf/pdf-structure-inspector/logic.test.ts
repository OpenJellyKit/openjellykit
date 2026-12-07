import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  inspectPdf,
  type ColorSpaceFact,
  type FontFact,
  type ImageFact,
  type PdfInspection,
} from '@/engines/pdf-inspect';
import { defaultValues } from '@/lib/fields';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { buildColorsReadout, colorSpaceLabel, imageColorLabel, inspectColors } from './colors';
import { buildFontsReadout, embeddingLabel, encodingLabel, fontType, inspectFonts } from './fonts';
import {
  buildReadout,
  createInspector,
  encryptionLabel,
  inspectStructure,
  inspectView,
  pageSizeLabel,
} from './logic';
import { fields, type View } from './options';
import { buildVersionReadout, checkVersion } from './version';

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

/*
 * The reports that were tools of their own: PDF Version Checker, PDF Font Inspector and PDF Color
 * Space Inspector are now this tool opened on their report. Each keeps its tests as they were.
 */
describe('the Version report', () => {
  const buildReadout = buildVersionReadout;

  const bytesOf = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0) & 255);

  function rows(readout: Readout, title: string): Record<string, string> {
    const section = readout.sections.find(
      (item): item is Extract<ReadoutSection, { kind: 'rows' }> =>
        item.kind === 'rows' && item.title === title,
    );
    return Object.fromEntries(section?.rows.map((row) => [row.label, row.value]) ?? []);
  }

  function stats(readout: Readout): Record<string, string> {
    const section = readout.sections.find((item) => item.kind === 'stats');
    return section?.kind === 'stats'
      ? Object.fromEntries(section.stats.map((stat) => [stat.label, stat.value]))
      : {};
  }

  const notes = (readout: Readout) =>
    readout.sections.flatMap((item) => (item.kind === 'note' ? [item.text] : []));

  async function plainPdf(edit?: (doc: PDFDocument) => void): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    doc.addPage();
    edit?.(doc);
    return doc.save({ useObjectStreams: false });
  }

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

  describe('checkVersion on real files', () => {
    it('says a value an encrypted file does not set is absent, not unreadable', async () => {
      const readout = await checkVersion(await encryptedPdf({ lang: false, xmp: false }));
      expect(rows(readout, 'Accessibility').Language).toBe('Not set');
      expect(rows(readout, 'Standards claimed')).toEqual({
        'PDF/A (archiving)': 'None claimed',
        'PDF/X (print exchange)': 'None claimed',
        'PDF/UA (accessibility)': 'None claimed',
      });
    });

    it('reads the claims of an encrypted file whose XMP is left in clear text', async () => {
      const readout = await checkVersion(await encryptedPdf({ clearXmp: true }));
      expect(rows(readout, 'Accessibility').Language).toBe('Cannot be read: encrypted');
      expect(Object.values(rows(readout, 'Standards claimed'))).toContain('PDF/A-2b');
    });

    it('says a PDF/X claim in the Info dictionary of an encrypted file cannot be read', async () => {
      const readout = await checkVersion(
        await encryptedPdf({ xmp: false, info: { GTS_PDFXVersion: 'PDF/X-1:2001', Title: 'Q3' } }),
      );
      expect(rows(readout, 'Standards claimed')['PDF/X (print exchange)']).toBe(
        'Cannot be read: encrypted',
      );
    });

    it('does not take /EncryptMetadata false on trust', async () => {
      // Not XMP: the stream is ciphertext whatever the flag says.
      const garbled = await checkVersion(
        await encryptedPdf({ clearXmp: true, xmpText: '\u00e9\u0001\u00ff\u0010' }),
      );
      expect(rows(garbled, 'Standards claimed')['PDF/A (archiving)']).toBe(
        'Cannot be read: encrypted',
      );
      // RC4 (/V 2) defines no such flag: the XMP is ciphertext.
      const rc4 = await checkVersion(await encryptedPdf({ clearXmp: true, v: 2 }));
      expect(rows(rc4, 'Standards claimed')['PDF/A (archiving)']).toBe('Cannot be read: encrypted');
    });

    it('says what encryption hides instead of reporting it absent', async () => {
      const readout = await checkVersion(await encryptedPdf());
      expect(readout.summary?.text).toBe('This file is PDF 1.7 and is encrypted.');
      expect(rows(readout, 'Accessibility').Language).toBe('Cannot be read: encrypted');
      expect(rows(readout, 'Standards claimed')).toEqual({
        'PDF/A (archiving)': 'Cannot be read: encrypted',
        'PDF/X (print exchange)': 'Cannot be read: encrypted',
        'PDF/UA (accessibility)': 'Cannot be read: encrypted',
      });
    });

    it('reports a fresh pdf-lib file: 1.7, not encrypted, untagged, not linearized', async () => {
      const readout = await checkVersion(await plainPdf());
      expect(readout.summary).toEqual({ tone: 'info', text: 'This file is PDF 1.7.' });
      expect(stats(readout)).toEqual({
        Version: '1.7',
        Encrypted: 'No',
        Tagged: 'No',
        'Fast web view': 'No',
      });
      expect(rows(readout, 'Version')).toMatchObject({
        Header: '%PDF-1.7',
        'Saved revisions': '1',
      });
      expect(rows(readout, 'Encryption')).toEqual({ Encrypted: 'Not encrypted' });
      expect(rows(readout, 'Accessibility')).toEqual({ Tagged: 'No', Language: 'Not set' });
      expect(rows(readout, 'Standards claimed')).toEqual({
        'PDF/A (archiving)': 'None claimed',
        'PDF/X (print exchange)': 'None claimed',
        'PDF/UA (accessibility)': 'None claimed',
      });
    });

    it('reports the catalog override, tagging, language and claims', async () => {
      const bytes = await plainPdf((doc) => {
        const { catalog, context } = doc;
        catalog.set(PDFName.of('Version'), PDFName.of('2.0'));
        catalog.set(PDFName.of('MarkInfo'), context.obj({ Marked: true }));
        catalog.set(PDFName.of('StructTreeRoot'), context.register(context.obj({})));
        catalog.set(PDFName.of('Lang'), PDFString.of('ja-JP'));
        const xmp =
          '<x><rdf:Description pdfaid:part="3" pdfaid:conformance="A" pdfuaid:part="1"/></x>';
        catalog.set(PDFName.of('Metadata'), context.register(context.stream(xmp)));
      });
      const readout = await checkVersion(bytes);
      expect(readout.summary?.text).toBe('This file is PDF 2.0.');
      expect(rows(readout, 'Version')['Catalog override']).toBe('2.0');
      expect(stats(readout).Tagged).toBe('Yes');
      expect(rows(readout, 'Accessibility')).toEqual({
        Tagged: 'Yes: has a structure tree for screen readers',
        Language: 'ja-JP',
      });
      expect(rows(readout, 'Standards claimed')).toMatchObject({
        'PDF/A (archiving)': 'PDF/A-3a',
        'PDF/UA (accessibility)': 'PDF/UA-1',
      });
      expect(notes(readout).some((text) => text.includes('does not validate'))).toBe(true);
    });

    it('warns when the file is marked tagged without a structure tree', async () => {
      const bytes = await plainPdf((doc) =>
        doc.catalog.set(PDFName.of('MarkInfo'), doc.context.obj({ Marked: true })),
      );
      expect(rows(await checkVersion(bytes), 'Accessibility').Tagged).toBe(
        'Marked as tagged, but no structure tree was found',
      );
    });

    it('does not call a file with a structure tree but no MarkInfo "marked as tagged"', async () => {
      const bytes = await plainPdf((doc) =>
        doc.catalog.set(
          PDFName.of('StructTreeRoot'),
          doc.context.register(doc.context.obj({ Type: 'StructTreeRoot' })),
        ),
      );
      expect(rows(await checkVersion(bytes), 'Accessibility').Tagged).toBe(
        'Has a structure tree, but is not marked as tagged',
      );
    });

    it('counts incremental updates and junk before the header', async () => {
      const base = await plainPdf();
      const updated = new Uint8Array([...bytesOf('JUNK'), ...base, ...bytesOf('\n%%EOF\n')]);
      const readout = await checkVersion(updated);
      const versionRows = rows(readout, 'Version');
      expect(versionRows['Bytes before the header']).toBe('4');
      expect(versionRows['Saved revisions']).toBe('2');
    });

    it('refuses something that is not a PDF', async () => {
      await expect(checkVersion(bytesOf('PK\u0003\u0004 not a pdf'))).rejects.toThrow(
        'This file is not a PDF.',
      );
      await expect(checkVersion(new Uint8Array(0))).rejects.toThrow('This file is not a PDF.');
    });
  });

  describe('buildReadout', () => {
    const base: PdfInspection = {
      header: {
        version: '1.6',
        headerOffset: 0,
        byteLength: 2048,
        linearization: null,
        revisions: 1,
        encryption: null,
      },
      encrypted: false,
      version: '1.6',
      document: null,
      resources: null,
    };

    it('describes AES encryption and every permission', () => {
      const readout = buildReadout({
        ...base,
        encrypted: true,
        header: {
          ...base.header,
          encryption: {
            filter: 'Standard',
            version: 5,
            revision: 6,
            method: 'aes',
            keyBits: 256,
            encryptsMetadata: true,
            permissions: {
              print: true,
              modify: false,
              copy: false,
              annotate: true,
              fillForms: true,
              accessibility: true,
              assemble: false,
              printHighQuality: false,
            },
          },
        },
      });
      expect(readout.summary?.text).toBe('This file is PDF 1.6 and is encrypted.');
      expect(rows(readout, 'Encryption')).toEqual({
        Method: 'AES, 256-bit key',
        'Security handler': 'Password (Standard)',
      });
      expect(rows(readout, 'Permissions set by the author')).toEqual({
        Printing: 'Allowed',
        'High-quality printing': 'Not allowed',
        'Changing the document': 'Not allowed',
        'Copying text and images': 'Not allowed',
        'Comments and form filling': 'Allowed',
        'Filling in forms': 'Allowed',
        'Text for screen readers': 'Allowed',
        'Inserting, rotating and deleting pages': 'Not allowed',
      });
      expect(stats(readout).Tagged).toBe('Unknown');
      expect(
        notes(readout).some((text) => text.includes('cannot be read without the password')),
      ).toBe(true);
    });

    it('warns about RC4, leaves out bits a revision 2 handler lacks, and notes open metadata', () => {
      const readout = buildReadout({
        ...base,
        encrypted: true,
        header: {
          ...base.header,
          encryption: {
            filter: 'Standard',
            version: 1,
            revision: 2,
            method: 'rc4',
            keyBits: 40,
            encryptsMetadata: false,
            permissions: {
              print: false,
              modify: true,
              copy: true,
              annotate: true,
              fillForms: null,
              accessibility: null,
              assemble: null,
              printHighQuality: null,
            },
          },
        },
      });
      expect(rows(readout, 'Encryption').Method).toBe('RC4, 40-bit key');
      const permissions = rows(readout, 'Permissions set by the author');
      expect(Object.keys(permissions)).toEqual([
        'Printing',
        'Changing the document',
        'Copying text and images',
        'Comments and form filling',
      ]);
      expect(notes(readout).some((text) => text.startsWith('RC4 encryption is obsolete'))).toBe(
        true,
      );
      expect(notes(readout).some((text) => text.includes('metadata was left unencrypted'))).toBe(
        true,
      );
    });

    it('names an unknown handler and method plainly', () => {
      const readout = buildReadout({
        ...base,
        encrypted: true,
        header: {
          ...base.header,
          encryption: {
            filter: 'Adobe.PubSec',
            version: null,
            revision: null,
            method: 'unknown',
            keyBits: null,
            encryptsMetadata: true,
            permissions: null,
          },
        },
      });
      expect(rows(readout, 'Encryption')).toEqual({
        Method: 'Not recognised',
        'Security handler': 'Adobe.PubSec',
      });
    });

    it('tells working fast web view from a stale one', () => {
      const good = buildReadout({
        ...base,
        header: {
          ...base.header,
          linearization: { declaredLength: 2048, matchesFile: true, pageCount: 12 },
        },
      });
      expect(stats(good)['Fast web view']).toBe('Yes');
      expect(rows(good, 'Fast web view')).toEqual({
        Linearized: 'Yes: the first page can show before the whole file arrives',
        'Pages declared': '12',
      });
      const stale = buildReadout({
        ...base,
        header: {
          ...base.header,
          revisions: 3,
          linearization: { declaredLength: 1000, matchesFile: false, pageCount: null },
        },
      });
      expect(stats(stale)['Fast web view']).toBe('No');
      expect(rows(stale, 'Fast web view').Linearized).toContain('changed afterwards');
      const revisions = stale.sections.find(
        (item) => item.kind === 'rows' && item.title === 'Version',
      );
      expect(
        revisions?.kind === 'rows' &&
          revisions.rows.find((row) => row.label === 'Saved revisions')?.hint,
      ).toBe(
        'Changed 2 times by incremental update after it was first written; earlier versions may still be inside the file.',
      );
    });
  });
});

describe('the Fonts report', () => {
  const buildReadout = buildFontsReadout;

  const font = (extra: Partial<FontFact> = {}): FontFact => ({
    resourceName: 'F1',
    baseFont: 'Helvetica',
    subtype: 'Type1',
    descendantSubtype: null,
    encoding: { kind: 'named', name: 'WinAnsiEncoding' },
    fontFile: null,
    embedded: false,
    subset: false,
    standard14: true,
    toUnicode: false,
    pages: [1],
    ...extra,
  });

  function table(readout: Readout): string[][] {
    const section = readout.sections.find((item) => item.kind === 'table');
    return section?.kind === 'table' ? section.rows : [];
  }

  const notes = (readout: Readout) =>
    readout.sections.flatMap((item) => (item.kind === 'note' ? [item.text] : []));

  const inspection = (fonts: FontFact[], truncated = false): PdfInspection => ({
    header: {
      version: '1.7',
      headerOffset: 0,
      byteLength: 100,
      linearization: null,
      revisions: 1,
      encryption: null,
    },
    encrypted: false,
    version: '1.7',
    document: null,
    resources: { fonts, images: [], colorSpaces: [], annotations: [], truncated },
  });

  describe('inspectFonts on real files', () => {
    it('lists a standard font drawn on two of three pages', async () => {
      const doc = await PDFDocument.create();
      const pages = [doc.addPage(), doc.addPage(), doc.addPage()];
      const helvetica = await doc.embedFont(StandardFonts.Helvetica);
      const courier = await doc.embedFont(StandardFonts.CourierBold);
      pages[0]?.drawText('One', { font: helvetica });
      pages[2]?.drawText('Three', { font: helvetica });
      pages[1]?.drawText('Two', { font: courier });
      const readout = await inspectFonts(await doc.save());
      expect(readout.summary).toEqual({
        tone: 'ok',
        text: '2 fonts, all embedded or built into every reader.',
      });
      expect(table(readout)).toEqual([
        ['Courier-Bold', 'Type 1', 'WinAnsiEncoding', 'Not embedded (standard font)', 'No', '2'],
        ['Helvetica', 'Type 1', 'WinAnsiEncoding', 'Not embedded (standard font)', 'No', '1, 3'],
      ]);
      expect(notes(readout).some((text) => text.startsWith('The 14 standard fonts'))).toBe(true);
    });

    it('says so when no page uses a font', async () => {
      const doc = await PDFDocument.create();
      doc.addPage();
      const readout = await inspectFonts(await doc.save());
      expect(readout.summary?.text).toContain('No fonts.');
      expect(readout.sections).toEqual([]);
    });

    it('flags a non-standard font that is not embedded', async () => {
      const doc = await PDFDocument.create();
      const page = doc.addPage();
      const { context } = doc;
      const arial = context.register(
        context.obj({
          Type: 'Font',
          Subtype: 'TrueType',
          BaseFont: 'Arial',
          Encoding: 'WinAnsiEncoding',
        }),
      );
      page.node.Resources()?.set(PDFName.of('Font'), context.obj({ F9: arial }));
      const readout = await inspectFonts(await doc.save());
      expect(readout.summary).toEqual({
        tone: 'warn',
        text: '1 font; 1 not embedded, so readers will substitute.',
      });
      expect(table(readout)[0]?.[3]).toBe('Not embedded: substituted');
      expect(notes(readout)[0]).toMatch(/^1 font is not embedded\./);
    });

    it('rejects a file that is not a PDF', async () => {
      await expect(inspectFonts(new TextEncoder().encode('{"json": true}'))).rejects.toThrow(
        'This file is not a PDF.',
      );
    });
  });

  describe('labels', () => {
    it('names every font type', () => {
      expect(fontType(font())).toBe('Type 1');
      expect(fontType(font({ fontFile: 'Type1C' }))).toBe('Type 1 (CFF)');
      expect(fontType(font({ subtype: 'TrueType' }))).toBe('TrueType');
      expect(fontType(font({ subtype: 'TrueType', fontFile: 'OpenType' }))).toBe(
        'TrueType, OpenType',
      );
      expect(fontType(font({ subtype: 'Type3' }))).toBe('Type 3');
      expect(fontType(font({ subtype: 'MMType1' }))).toBe('Multiple Master');
      expect(fontType(font({ subtype: 'Type0', descendantSubtype: 'CIDFontType2' }))).toBe(
        'Type 0 (CID, TrueType)',
      );
      expect(fontType(font({ subtype: 'Type0', descendantSubtype: 'CIDFontType0' }))).toBe(
        'Type 0 (CID, CFF)',
      );
      expect(fontType(font({ subtype: 'Type0', fontFile: 'OpenType' }))).toBe(
        'Type 0 (CID, CFF), OpenType',
      );
      expect(fontType(font({ subtype: 'Weird' }))).toBe('Weird');
      expect(fontType(font({ subtype: null }))).toBe('Unknown');
    });

    it('names every encoding', () => {
      expect(encodingLabel(font({ encoding: null }))).toBe('Built-in');
      expect(encodingLabel(font({ encoding: { kind: 'named', name: 'Identity-H' } }))).toBe(
        'Identity-H',
      );
      expect(encodingLabel(font({ encoding: { kind: 'cmap', name: null } }))).toBe('Embedded CMap');
      expect(encodingLabel(font({ encoding: { kind: 'cmap', name: 'Adobe-Japan1-UCS2' } }))).toBe(
        'Adobe-Japan1-UCS2',
      );
      expect(
        encodingLabel(font({ encoding: { kind: 'differences', base: 'MacRomanEncoding' } })),
      ).toBe('Custom, from MacRomanEncoding');
      expect(encodingLabel(font({ encoding: { kind: 'differences', base: null } }))).toBe('Custom');
    });

    it('names every embedding state', () => {
      expect(embeddingLabel(font({ embedded: true, subset: true }))).toBe('Embedded subset');
      expect(embeddingLabel(font({ embedded: true }))).toBe('Embedded');
      expect(embeddingLabel(font())).toBe('Not embedded (standard font)');
      expect(embeddingLabel(font({ standard14: false }))).toBe('Not embedded: substituted');
    });
  });

  describe('buildReadout', () => {
    it('sorts by name, keeps Unicode names, and handles unnamed fonts', () => {
      const readout = buildReadout(
        inspection([
          font({
            baseFont: 'Zapfino',
            standard14: false,
            embedded: true,
            fontFile: 'TrueType',
            subtype: 'TrueType',
            toUnicode: true,
            pages: [2, 3, 4],
          }),
          font({
            baseFont: 'ABCDEF+ヒラギノ角ゴ',
            subtype: 'Type0',
            descendantSubtype: 'CIDFontType0',
            standard14: false,
            embedded: true,
            subset: true,
            fontFile: 'CIDFontType0C',
            encoding: { kind: 'named', name: 'Identity-H' },
            toUnicode: false,
          }),
          font({
            baseFont: null,
            subtype: 'Type3',
            resourceName: 'T3',
            embedded: true,
            fontFile: 'Type3',
            standard14: false,
            encoding: { kind: 'differences', base: null },
          }),
        ]),
      );
      expect(table(readout).map((row) => row[0])).toEqual([
        '(unnamed, T3)',
        'ABCDEF+ヒラギノ角ゴ',
        'Zapfino',
      ]);
      expect(table(readout)[2]?.[5]).toBe('2–4');
      // Only the CID font lacks a map that matters.
      expect(notes(readout).some((text) => text.startsWith('1 font has no Unicode map'))).toBe(
        true,
      );
      expect(readout.summary?.tone).toBe('ok');
    });

    it('counts embedded, subset and missing fonts in the stats', () => {
      const readout = buildReadout(
        inspection([
          font(),
          font({ baseFont: 'A', standard14: false }),
          font({ baseFont: 'B', standard14: false }),
          font({ baseFont: 'C', embedded: true, subset: true, standard14: false }),
        ]),
      );
      const stats = readout.sections[0];
      expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
        '4',
        '1',
        '1',
        '3',
      ]);
      expect(readout.summary?.text).toBe('4 fonts; 2 not embedded, so readers will substitute.');
      expect(notes(readout)[0]).toMatch(/^2 fonts are not embedded\./);
    });

    it('says when the list may be incomplete', () => {
      expect(notes(buildReadout(inspection([font()], true)))).toContain(
        'This PDF is very large; the walk through its resources stopped early, so the list may be incomplete.',
      );
    });

    it('explains an encrypted file it cannot read', () => {
      const readout = buildReadout({ ...inspection([]), resources: null, encrypted: true });
      expect(readout.summary).toEqual({
        tone: 'warn',
        text: 'This PDF is encrypted, and its fonts cannot be read without the password.',
      });
    });

    it('handles thousands of fonts', () => {
      const many = Array.from({ length: 5000 }, (_, i) =>
        font({ baseFont: `Font${i}`, pages: [i + 1] }),
      );
      const readout = buildReadout(inspection(many));
      expect(table(readout)).toHaveLength(500);
      expect(notes(readout)).toContain(
        'The table shows the first 500 of 5000 fonts, in name order.',
      );
      const stats = readout.sections[0];
      expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('5000');
    });
  });
});

describe('the Color spaces report', () => {
  const buildReadout = buildColorsReadout;

  const space = (family: string, extra: Partial<ColorSpaceFact> = {}): ColorSpaceFact => ({
    family,
    components: null,
    base: null,
    profile: null,
    colors: null,
    colorants: [],
    ...extra,
  });

  const image = (extra: Partial<ImageFact> = {}): ImageFact => ({
    width: 100,
    height: 50,
    bitsPerComponent: 8,
    colorSpace: space('DeviceRGB', { components: 3 }),
    filters: ['DCTDecode'],
    stencilMask: false,
    masked: false,
    storedBytes: 1000,
    pages: [1],
    ...extra,
  });

  function inspection(resources: Partial<NonNullable<PdfInspection['resources']>>): PdfInspection {
    return {
      header: {
        version: '1.7',
        headerOffset: 0,
        byteLength: 100,
        linearization: null,
        revisions: 1,
        encryption: null,
      },
      encrypted: false,
      version: '1.7',
      document: {
        catalogVersion: null,
        pageCount: 1,
        pageSizes: [],
        tagged: false,
        structureTree: false,
        suspectTags: false,
        language: null,
        title: null,
        author: null,
        creator: null,
        producer: null,
        outlineItems: 0,
        formFields: 0,
        xfa: false,
        javascript: false,
        embeddedFiles: [],
        outputIntents: [],
        claims: { pdfa: null, pdfua: null, pdfx: null },
        hasXmp: false,
      },
      resources: {
        fonts: [],
        images: [],
        colorSpaces: [],
        annotations: [],
        truncated: false,
        ...resources,
      },
    };
  }

  function tables(readout: Readout): Record<string, string[][]> {
    return Object.fromEntries(
      readout.sections.flatMap((item) =>
        item.kind === 'table' && item.title ? [[item.title, item.rows]] : [],
      ),
    );
  }

  function stats(readout: Readout): Record<string, string> {
    const section = readout.sections.find((item) => item.kind === 'stats');
    return section?.kind === 'stats'
      ? Object.fromEntries(section.stats.map((stat) => [stat.label, stat.value]))
      : {};
  }

  const notes = (readout: Readout) =>
    readout.sections.flatMap((item) => (item.kind === 'note' ? [item.text] : []));

  describe('colorSpaceLabel', () => {
    it('describes each family in words', () => {
      expect(colorSpaceLabel(space('DeviceCMYK'))).toBe('DeviceCMYK');
      expect(colorSpaceLabel(space('ICCBased', { components: 3 }))).toBe('ICC-based, 3 channels');
      expect(colorSpaceLabel(space('ICCBased', { components: 4, profile: 'Coated FOGRA39' }))).toBe(
        'ICC-based, 4 channels (Coated FOGRA39)',
      );
      expect(colorSpaceLabel(space('ICCBased'))).toBe('ICC-based, ? channels');
      expect(colorSpaceLabel(space('Indexed', { colors: 256, base: space('DeviceRGB') }))).toBe(
        'Indexed, 256 colors on DeviceRGB',
      );
      expect(
        colorSpaceLabel(
          space('Separation', { colorants: ['PANTONE 286 C'], base: space('DeviceCMYK') }),
        ),
      ).toBe('Separation “PANTONE 286 C” (alternate DeviceCMYK)');
      expect(colorSpaceLabel(space('Separation'))).toBe('Separation “?” (alternate Not stated)');
      expect(
        colorSpaceLabel(space('DeviceN', { colorants: ['Cyan', '金'], base: space('DeviceCMYK') })),
      ).toBe('DeviceN: Cyan, 金 (alternate DeviceCMYK)');
      expect(colorSpaceLabel(space('Pattern'))).toBe('Pattern');
      expect(colorSpaceLabel(space('Pattern', { base: space('DeviceGray') }))).toBe(
        'Pattern on DeviceGray',
      );
      expect(colorSpaceLabel(space('Strange'))).toBe('Strange');
    });

    it('describes masks, JPEG 2000 and transparency', () => {
      expect(imageColorLabel(image({ stencilMask: true, colorSpace: null }))).toBe(
        'Stencil mask (painted in the fill color)',
      );
      expect(imageColorLabel(image({ colorSpace: null, filters: ['JPXDecode'] }))).toBe(
        'Embedded in the JPEG 2000 data',
      );
      expect(imageColorLabel(image({ colorSpace: null, filters: [] }))).toBe('Not stated');
      expect(imageColorLabel(image({ masked: true }))).toBe('DeviceRGB, with transparency');
    });
  });

  describe('buildReadout', () => {
    it('counts images by model and notes RGB, mixing and spot inks', () => {
      const readout = buildReadout(
        inspection({
          images: [
            image(),
            image({ pages: [2, 3], colorSpace: space('ICCBased', { components: 4 }) }),
            image({ colorSpace: space('Indexed', { colors: 4, base: space('DeviceGray') }) }),
            image({
              colorSpace: space('Separation', { colorants: ['Gold'], base: space('DeviceCMYK') }),
            }),
            image({ stencilMask: true, colorSpace: null, bitsPerComponent: 1, filters: [] }),
          ],
          colorSpaces: [
            {
              colorSpace: space('DeviceN', { colorants: ['Cyan', 'Silver'] }),
              source: 'resource',
              pages: [4],
            },
          ],
        }),
      );
      expect(readout.summary?.text).toBe('4 images; color spaces found: RGB, CMYK, Gray, Spot.');
      expect(stats(readout)).toEqual({ Images: '4', RGB: '1', CMYK: '1', Gray: '1', Spot: '1' });
      expect(tables(readout).Images).toHaveLength(5);
      expect(tables(readout).Images?.[1]).toEqual([
        '2–3',
        '100 × 50',
        'ICC-based, 4 channels',
        '8',
        'DCTDecode',
      ]);
      expect(tables(readout).Images?.[4]?.[4]).toBe('None');
      expect(tables(readout)['Color spaces for artwork and transparency']).toEqual([
        ['DeviceN: Cyan, Silver (alternate Not stated)', 'Named color space', '4'],
      ]);
      const all = notes(readout);
      expect(all.some((text) => text.startsWith('1 image is RGB.'))).toBe(true);
      expect(all.some((text) => text.startsWith('This file mixes RGB and CMYK.'))).toBe(true);
      expect(all).toContain('Spot colors (separate inks): Gold, Silver.');
      expect(all.some((text) => text.startsWith('No output intent'))).toBe(true);
    });

    it('summarises annotations and warns only about ones that should mark the page', () => {
      const readout = buildReadout(
        inspection({
          annotations: [
            { subtype: 'Link', page: 1, flags: 0, hidden: false, printable: false },
            { subtype: 'Link', page: 2, flags: 4, hidden: false, printable: true },
            { subtype: 'Text', page: 1, flags: 0, hidden: false, printable: false },
            { subtype: 'Widget', page: 3, flags: 4, hidden: false, printable: true },
            { subtype: 'Square', page: 3, flags: 2, hidden: true, printable: false },
          ],
        }),
      );
      expect(tables(readout).Annotations).toEqual([
        ['Link', '2', '1 of 2', '1–2'],
        ['Square', '1', '0 of 1', '3'],
        ['Text', '1', '0 of 1', '1'],
        ['Widget', '1', '1 of 1', '3'],
      ]);
      expect(notes(readout)).toContain(
        '1 annotation is not set to print. Comments and form widgets without the print flag disappear on paper.',
      );
      expect(readout.summary?.text).toBe('0 images; no color spaces found.');
    });

    it('shows the output intent and caps the image table', () => {
      const result = inspection({
        images: Array.from({ length: 501 }, (_, i) => image({ pages: [i + 1] })),
      });
      result.document?.outputIntents.push({
        subtype: 'GTS_PDFX',
        condition: 'FOGRA39',
        profile: 'Coated FOGRA39 (ISO 12647-2:2004)',
      });
      const readout = buildReadout(result);
      expect(tables(readout).Images).toHaveLength(500);
      expect(notes(readout)).toContain('The table shows the first 500 of 501 images.');
      expect(stats(readout).Images).toBe('501');
      expect(notes(readout).some((text) => text.startsWith('No output intent'))).toBe(false);
      const intent = readout.sections.find((item) => item.kind === 'rows');
      expect(intent?.kind === 'rows' && intent.rows.map((row) => row.value)).toEqual([
        'GTS_PDFX',
        'FOGRA39',
        'Coated FOGRA39 (ISO 12647-2:2004)',
      ]);
    });

    it('explains an encrypted file it cannot read', () => {
      const readout = buildReadout({ ...inspection({}), resources: null, document: null });
      expect(readout.summary?.tone).toBe('warn');
      expect(readout.summary?.text).toContain('encrypted');
    });

    it('says when the walk stopped early', () => {
      expect(notes(buildReadout(inspection({ truncated: true })))).toContain(
        'This PDF is very large; the walk through its resources stopped early, so these lists may be incomplete.',
      );
    });
  });

  describe('inspectColors on a real file', () => {
    it('reads images, a shading and annotations built with pdf-lib', async () => {
      const doc = await PDFDocument.create();
      const page = doc.addPage();
      const { context } = doc;
      const cmyk = context.register(
        context.stream(new Uint8Array(4), {
          Type: 'XObject',
          Subtype: 'Image',
          Width: 1,
          Height: 1,
          BitsPerComponent: 8,
          ColorSpace: 'DeviceCMYK',
        }),
      );
      page.node.setXObject(PDFName.of('Im0'), cmyk);
      page.node
        .Resources()
        ?.set(
          PDFName.of('Shading'),
          context.obj({ Sh0: context.obj({ ShadingType: 2, ColorSpace: 'DeviceRGB' }) }),
        );
      page.node.set(
        PDFName.of('Annots'),
        context.obj([context.obj({ Subtype: 'Highlight', F: 4, Contents: PDFString.of('note') })]),
      );
      const readout = await inspectColors(await doc.save());
      expect(readout.summary?.text).toBe('1 image; color spaces found: RGB, CMYK.');
      expect(tables(readout).Images).toEqual([['1', '1 × 1', 'DeviceCMYK', '8', 'None']]);
      expect(tables(readout)['Color spaces for artwork and transparency']).toEqual([
        ['DeviceRGB', 'Gradient (shading)', '1'],
      ]);
      expect(tables(readout).Annotations).toEqual([['Highlight', '1', '1 of 1', '1']]);
    });

    it('rejects a file that is not a PDF', async () => {
      await expect(inspectColors(new Uint8Array([0xff, 0xd8, 0xff]))).rejects.toThrow(
        'This file is not a PDF.',
      );
    });
  });
});

describe('one PDF, four reports', () => {
  const VIEWS: View[] = ['structure', 'version', 'fonts', 'colors'];

  async function samplePdf(pages = 2): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let index = 0; index < pages; index++) doc.addPage().drawText('Hello', { font });
    return doc.save();
  }

  it('offers the four reports and starts on the structure', () => {
    expect(fields.view.options.map((option) => option.value)).toEqual(VIEWS);
    expect(defaultValues(fields)).toEqual({ view: 'structure' });
  });

  it('writes for each report what that report’s own function writes', async () => {
    const bytes = await samplePdf();
    expect(await inspectView(bytes, 'structure')).toEqual(await inspectStructure(bytes));
    expect(await inspectView(bytes, 'version')).toEqual(await checkVersion(bytes));
    expect(await inspectView(bytes, 'fonts')).toEqual(await inspectFonts(bytes));
    expect(await inspectView(bytes, 'colors')).toEqual(await inspectColors(bytes));
    const summaries = await Promise.all(
      VIEWS.map(async (view) => (await inspectView(bytes, view)).summary?.text),
    );
    expect(summaries).toEqual([
      'PDF 1.7, 2 pages.',
      'This file is PDF 1.7.',
      '1 font, all embedded or built into every reader.',
      '0 images; no color spaces found.',
    ]);
  });

  it('reads a file once, however many of its reports are asked for', async () => {
    const bytes = await samplePdf();
    const read = vi.fn(async () => bytes);
    const inspect = vi.fn(inspectPdf);
    const report = createInspector(inspect);
    for (const view of ['structure', 'fonts', 'colors', 'version', 'structure'] as const) {
      expect(await report(1, view, read), view).toEqual(await inspectView(bytes, view));
    }
    expect(read).toHaveBeenCalledTimes(1);
    expect(inspect).toHaveBeenCalledTimes(1);
  });

  it('reads another file when it is given one, and forgets the first', async () => {
    const first = await samplePdf(1);
    const second = await samplePdf(3);
    const read = vi.fn(async () => first);
    const readSecond = vi.fn(async () => second);
    const report = createInspector();
    expect((await report(1, 'structure', read)).summary?.text).toBe('PDF 1.7, 1 page.');
    expect((await report(2, 'structure', readSecond)).summary?.text).toBe('PDF 1.7, 3 pages.');
    expect((await report(2, 'fonts', readSecond)).summary?.text).toBe(
      '1 font, all embedded or built into every reader.',
    );
    expect(readSecond).toHaveBeenCalledTimes(1);
    // Back to the first file: only the latest one is kept, so it is read again.
    expect((await report(1, 'structure', read)).summary?.text).toBe('PDF 1.7, 1 page.');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('writes a version report without walking the pages, then walks them once when needed', async () => {
    const bytes = await samplePdf();
    const read = vi.fn(async () => bytes);
    const inspect = vi.fn(inspectPdf);
    const report = createInspector(inspect);
    expect(await report(1, 'version', read)).toEqual(await checkVersion(bytes));
    expect(inspect).toHaveBeenLastCalledWith(bytes, { resources: false });
    expect(await report(1, 'version', read)).toEqual(await checkVersion(bytes));
    expect(inspect).toHaveBeenCalledTimes(1);
    // The fonts are not in a header-only inspection, so this one reads the file in full...
    expect(await report(1, 'fonts', read)).toEqual(await inspectFonts(bytes));
    expect(inspect).toHaveBeenLastCalledWith(bytes, { resources: true });
    // ...and every report after it, the version's included, is written from that.
    expect(await report(1, 'version', read)).toEqual(await checkVersion(bytes));
    expect(await report(1, 'colors', read)).toEqual(await inspectColors(bytes));
    expect(inspect).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('does not keep a file that could not be read', async () => {
    const report = createInspector();
    const notPdf = vi.fn(async () => new TextEncoder().encode('plainly not a PDF'));
    await expect(report(1, 'fonts', notPdf)).rejects.toThrow();
    await expect(report(1, 'structure', notPdf)).rejects.toThrow();
    expect(notPdf).toHaveBeenCalledTimes(2);
    const failing = vi.fn(async (): Promise<Uint8Array> => {
      throw new Error('the file could not be opened');
    });
    await expect(report(2, 'version', failing)).rejects.toThrow('the file could not be opened');
    // The same file again, readable this time, is inspected rather than failing from memory.
    const bytes = await samplePdf();
    expect((await report(2, 'version', async () => bytes)).summary?.text).toBe(
      'This file is PDF 1.7.',
    );
  });

  it('answers two reports asked for together from one read', async () => {
    const bytes = await samplePdf();
    const read = vi.fn(async () => bytes);
    const report = createInspector();
    const [fonts, colors] = await Promise.all([
      report(1, 'fonts', read),
      report(1, 'colors', read),
    ]);
    expect(fonts).toEqual(await inspectFonts(bytes));
    expect(colors).toEqual(await inspectColors(bytes));
    expect(read).toHaveBeenCalledTimes(1);
  });
});
