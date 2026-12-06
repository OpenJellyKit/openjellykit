import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { PdfInspection } from '@/engines/pdf-inspect';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { buildReadout, checkVersion } from './logic';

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
    expect(rows(readout, 'Version')).toMatchObject({ Header: '%PDF-1.7', 'Saved revisions': '1' });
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
    expect(notes(readout).some((text) => text.startsWith('RC4 encryption is obsolete'))).toBe(true);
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
