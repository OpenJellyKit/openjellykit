import * as PdfLib from 'pdf-lib';
import { PDFArray, PDFHexString, PDFName, PDFString } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { PdfReader } from './document';
import {
  addImage,
  bytesOf,
  drawWithStandardFont,
  makeDocument,
  makeIccProfile,
  rawPdf,
  save,
} from './fixtures.test-helpers';
import {
  colorModel,
  formatPageList,
  iccProfileName,
  inspectPdf,
  LIMITS,
  readPdfHeader,
  type ColorSpaceFact,
} from './index';

describe('colorModel', () => {
  const space = (family: string, extra: Partial<ColorSpaceFact> = {}): ColorSpaceFact => ({
    family,
    components: null,
    base: null,
    profile: null,
    colors: null,
    colorants: [],
    ...extra,
  });

  it('resolves device, ICC, indexed and spot spaces', () => {
    expect(colorModel(space('DeviceGray'))).toBe('gray');
    expect(colorModel(space('CalRGB'))).toBe('rgb');
    expect(colorModel(space('DeviceCMYK'))).toBe('cmyk');
    expect(colorModel(space('ICCBased', { components: 4 }))).toBe('cmyk');
    expect(colorModel(space('ICCBased', { components: 3 }))).toBe('rgb');
    expect(colorModel(space('ICCBased', { components: 3, base: space('Lab') }))).toBe('lab');
    expect(colorModel(space('ICCBased', { components: 1 }))).toBe('gray');
    expect(colorModel(space('ICCBased'))).toBe('other');
    expect(colorModel(space('Indexed', { base: space('DeviceCMYK') }))).toBe('cmyk');
    expect(colorModel(space('Indexed'))).toBe('other');
    expect(colorModel(space('Separation'))).toBe('spot');
    expect(colorModel(space('DeviceN'))).toBe('spot');
    expect(colorModel(space('Unknown'))).toBe('other');
  });
});

describe('formatPageList', () => {
  it('compresses runs, sorts and removes repeats', () => {
    expect(formatPageList([])).toBe('');
    expect(formatPageList([4])).toBe('4');
    expect(formatPageList([10, 9, 1, 2, 3, 7, 3])).toBe('1–3, 7, 9–10');
    expect(formatPageList(Array.from({ length: 10_000 }, (_, i) => i + 1))).toBe('1–10000');
  });
});

function linearizedPdf(extra = ''): Uint8Array {
  const body = (length: number) =>
    `%PDF-1.4\n%\xe2\xe3\xcf\xd3\n4 0 obj\n<< /Linearized 1 /L ${String(length).padStart(6, '0')} /H [ 1 2 ] /O 6 /E 9 /N 3 /T 9 >>\nendobj\ntrailer << >>\n%%EOF\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n${extra}`;
  const length = body(0).length - extra.length;
  return bytesOf(body(length));
}

describe('readPdfHeader', () => {
  it('reads the version and counts one revision for a fresh file', async () => {
    const fixture = await makeDocument();
    const header = readPdfHeader(await save(fixture));
    expect(header.version).toBe('1.7');
    expect(header.headerOffset).toBe(0);
    expect(header.revisions).toBe(1);
    expect(header.linearization).toBeNull();
    expect(header.encryption).toBeNull();
  });

  it('finds a header after leading junk, within the first kilobyte', () => {
    const header = readPdfHeader(bytesOf(`${'x'.repeat(100)}%PDF-2.0\n%%EOF`));
    expect(header.version).toBe('2.0');
    expect(header.headerOffset).toBe(100);
  });

  it('refuses a file with no header, or one too far in', () => {
    for (const text of ['', 'hello', `${'x'.repeat(2000)}%PDF-1.4`, '%PDF-x.y']) {
      expect(() => readPdfHeader(bytesOf(text))).toThrow(ToolError);
      expect(() => readPdfHeader(bytesOf(text))).toThrow('This file is not a PDF.');
    }
  });

  it('recognises a linearized file whose length matches', () => {
    const header = readPdfHeader(linearizedPdf());
    expect(header.linearization).toEqual({
      declaredLength: header.byteLength,
      matchesFile: true,
      pageCount: 3,
    });
    // Two %%EOF markers, but the first belongs to the first-page trailer.
    expect(header.revisions).toBe(1);
  });

  it('says when a linearized file was updated afterwards', () => {
    const header = readPdfHeader(linearizedPdf('2 0 obj << >> endobj\n%%EOF\n'));
    expect(header.linearization?.matchesFile).toBe(false);
    expect(header.revisions).toBe(2);
  });

  it('counts incremental updates', () => {
    const header = readPdfHeader(bytesOf('%PDF-1.5\n%%EOF\nmore\n%%EOF\nagain\n%%EOF\n'));
    expect(header.revisions).toBe(3);
  });

  it('ignores a /Linearized key that is not in the first object', () => {
    const header = readPdfHeader(
      bytesOf(`%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n2 0 obj << /Linearized 1 >> endobj`),
    );
    expect(header.linearization).toBeNull();
  });
});

describe('encryption', () => {
  const encrypted = (dict: string) =>
    bytesOf(
      `%PDF-1.6\n1 0 obj << /Type /Catalog >> endobj\n15 0 obj << /X 1 >> endobj\n5 0 obj ${dict} endobj\ntrailer << /Root 1 0 R /Encrypt 5 0 R >>\n%%EOF\n`,
    );

  it('reads AES-256 (revision 6) and the permission bits', () => {
    // -61 = all bits set except print (3), modify (4), copy (5) and annotate (6).
    const header = readPdfHeader(
      encrypted(
        '<< /Filter /Standard /V 5 /R 6 /Length 256 /P -61 /CF << /StdCF << /CFM /AESV3 /Length 32 >> >> /EncryptMetadata false >>',
      ),
    );
    expect(header.encryption).toEqual({
      filter: 'Standard',
      version: 5,
      revision: 6,
      method: 'aes',
      keyBits: 256,
      permissions: {
        print: false,
        modify: false,
        copy: false,
        annotate: false,
        fillForms: true,
        accessibility: true,
        assemble: true,
        printHighQuality: true,
      },
      encryptsMetadata: false,
    });
  });

  it('reads AES-128 from the crypt filter, not from its byte length', () => {
    const facts = readPdfHeader(
      encrypted(
        '<< /Filter /Standard /V 4 /R 4 /Length 128 /P -4 /CF << /StdCF << /CFM /AESV2 /Length 16 >> >> /StmF /StdCF /StrF /StdCF >>',
      ),
    ).encryption;
    expect(facts?.method).toBe('aes');
    expect(facts?.keyBits).toBe(128);
    expect(facts?.permissions?.print).toBe(true);
    expect(facts?.encryptsMetadata).toBe(true);
  });

  it('reads RC4 40-bit (revision 2) with no separate bits for forms', () => {
    const facts = readPdfHeader(encrypted('<< /Filter /Standard /V 1 /R 2 /P -60 >>')).encryption;
    expect(facts?.method).toBe('rc4');
    expect(facts?.keyBits).toBe(40);
    expect(facts?.permissions?.fillForms).toBeNull();
    expect(facts?.permissions?.print).toBe(true);
  });

  it('reads RC4 128-bit and a direct dictionary in the trailer', () => {
    const facts = readPdfHeader(
      bytesOf(
        '%PDF-1.4\ntrailer << /Encrypt << /Filter /Standard /V 2 /R 3 /Length 128 /P -1 >> >>\n%%EOF',
      ),
    ).encryption;
    expect(facts?.method).toBe('rc4');
    expect(facts?.keyBits).toBe(128);
  });

  it('does not mistake /EncryptMetadata or object 15 for object 5', () => {
    const facts = readPdfHeader(
      bytesOf(
        '%PDF-1.6\n5 0 obj << /Filter /Standard /V 4 /R 4 /CF << /StdCF << /CFM /V2 >> >> /P -4 >> endobj\n15 0 obj << /V 5 >> endobj\ntrailer << /Encrypt 5 0 R >> /EncryptMetadata false\n%%EOF',
      ),
    ).encryption;
    expect(facts?.version).toBe(4);
    expect(facts?.method).toBe('rc4');
  });

  it('reports a certificate handler by its name', () => {
    const facts = readPdfHeader(encrypted('<< /Filter /Adobe.PubSec /V 9 /R 9 >>')).encryption;
    expect(facts?.filter).toBe('Adobe.PubSec');
    expect(facts?.method).toBe('unknown');
    expect(facts?.permissions).toBeNull();
  });

  it('still gives header facts when the objects cannot be parsed', async () => {
    const bytes = bytesOf(
      '%PDF-1.7\nstream garbage \x00\x01\x02 endstream\n5 0 obj << /Filter /Standard /V 5 /R 6 /P -1 >> endobj\ntrailer << /Encrypt 5 0 R >>\n%%EOF',
    );
    const result = await inspectPdf(bytes);
    expect(result.encrypted).toBe(true);
    expect(result.document).toBeNull();
    expect(result.resources).toBeNull();
    expect(result.version).toBe('1.7');
  });

  it('hides strings in an encrypted file it can parse', async () => {
    const fixture = await makeDocument();
    fixture.doc.setTitle('Ciphertext really');
    const bytes = await save(fixture);
    const text = new TextDecoder('latin1').decode(bytes);
    const patched = bytesOf(
      text.replace('trailer\n<<', 'trailer\n<<\n/Encrypt << /Filter /Standard /V 2 /R 3 /P -1 >>'),
    );
    const result = await inspectPdf(patched);
    expect(result.encrypted).toBe(true);
    expect(result.document?.pageCount).toBe(1);
    expect(result.document?.title).toBeNull();
  });
});

describe('iccProfileName', () => {
  it('reads a version 2 description', () => {
    expect(iccProfileName(makeIccProfile('sRGB IEC61966-2.1'))).toBe('sRGB IEC61966-2.1');
  });

  it('reads a version 4 multi-language description, including non-Latin text', () => {
    expect(iccProfileName(makeIccProfile('Coated FOGRA39 — Ελληνικά', 4))).toBe(
      'Coated FOGRA39 — Ελληνικά',
    );
  });

  it('gives null for anything that is not a readable profile', () => {
    expect(iccProfileName(new Uint8Array(0))).toBeNull();
    expect(iccProfileName(new Uint8Array(500))).toBeNull();
    const truncated = makeIccProfile('Name').slice(0, 150);
    expect(iccProfileName(truncated)).toBeNull();
    // A tag table that claims four billion tags must not loop over them.
    const lying = makeIccProfile('Name');
    lying.set([255, 255, 255, 255], 128);
    expect(iccProfileName(lying)).toBe('Name');
    // A truncated tag table claiming many tags with no matching desc entry stops cleanly.
    const shortTable = new Uint8Array(140);
    shortTable.set([0x61, 0x63, 0x73, 0x70], 36); // 'acsp'
    shortTable.set([0, 0, 0, 50], 128);
    expect(iccProfileName(shortTable)).toBeNull();
  });
});

describe('inspectPdf: document facts', () => {
  it('reads page count, sizes, rotation and metadata', async () => {
    const fixture = await makeDocument(3);
    fixture.pages[1]?.setSize(595.28, 841.89);
    fixture.pages[2]?.setRotation({ type: 'degrees', angle: 90 } as never);
    fixture.doc.setTitle('Résumé 履歴書 🗂️');
    fixture.doc.setAuthor('Zoë');
    fixture.doc.setProducer('Test producer');
    const result = await inspectPdf(await save(fixture));
    const doc = result.document;
    expect(doc?.pageCount).toBe(3);
    expect(doc?.pageSizes).toEqual([
      { width: 612, height: 792, count: 1 },
      { width: 595.3, height: 841.9, count: 1 },
      { width: 792, height: 612, count: 1 },
    ]);
    expect(doc?.title).toBe('Résumé 履歴書 🗂️');
    expect(doc?.author).toBe('Zoë');
    expect(doc?.producer).toBe('Test producer');
    expect(doc?.tagged).toBe(false);
    expect(doc?.language).toBeNull();
    expect(result.encrypted).toBe(false);
    expect(result.version).toBe('1.7');
  });

  it('sizes pages as readers show them: crop clipped to the media box, user unit applied', async () => {
    const result = await inspectPdf(
      rawPdf([
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /CropBox [-50 -50 2000 2000] >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 50] /UserUnit 10 /Rotate 90 >>',
      ]),
    );
    expect(result.document?.pageSizes).toEqual([
      { width: 595.3, height: 841.9, count: 1 },
      { width: 500, height: 1000, count: 1 },
    ]);
  });

  it('reads tagging, language, outline, forms, scripts and the catalog version', async () => {
    const fixture = await makeDocument();
    const { context, catalog } = fixture.doc;
    catalog.set(PDFName.of('MarkInfo'), context.obj({ Marked: true }));
    catalog.set(
      PDFName.of('StructTreeRoot'),
      context.register(context.obj({ Type: 'StructTreeRoot' })),
    );
    catalog.set(PDFName.of('Lang'), PDFString.of('de-CH'));
    catalog.set(PDFName.of('Version'), PDFName.of('2.0'));
    const childA = context.nextRef();
    const childB = context.nextRef();
    const top = context.nextRef();
    context.assign(childB, context.obj({ Title: PDFString.of('B') }));
    context.assign(childA, context.obj({ Title: PDFString.of('A'), Next: childB }));
    context.assign(top, context.obj({ Title: PDFString.of('Top'), First: childA }));
    catalog.set(PDFName.of('Outlines'), context.obj({ First: top, Count: 3 }));
    const field = context.obj({ T: PDFString.of('name'), FT: 'Tx' });
    const parent = context.obj({
      T: PDFString.of('group'),
      Kids: [context.obj({ T: PDFString.of('a') }), context.obj({ T: PDFString.of('b') })],
    });
    catalog.set(PDFName.of('AcroForm'), context.obj({ Fields: [field, parent] }));
    catalog.set(PDFName.of('OpenAction'), context.obj({ S: 'JavaScript', JS: PDFString.of('1') }));
    const result = await inspectPdf(await save(fixture));
    expect(result.document).toMatchObject({
      tagged: true,
      structureTree: true,
      language: 'de-CH',
      catalogVersion: '2.0',
      outlineItems: 3,
      formFields: 3,
      xfa: false,
      javascript: true,
    });
    expect(result.version).toBe('2.0');
  });

  it('never lowers the version from the catalog', async () => {
    const fixture = await makeDocument();
    fixture.doc.catalog.set(PDFName.of('Version'), PDFName.of('1.3'));
    expect((await inspectPdf(await save(fixture))).version).toBe('1.7');
  });

  it('survives an outline that loops back on itself', async () => {
    const fixture = await makeDocument();
    const { context, catalog } = fixture.doc;
    const a = context.nextRef();
    const b = context.nextRef();
    context.assign(a, context.obj({ Next: b, First: a }));
    context.assign(b, context.obj({ Next: a }));
    catalog.set(PDFName.of('Outlines'), context.obj({ First: a }));
    const result = await inspectPdf(await save(fixture));
    expect(result.document?.outlineItems).toBe(2);
  });

  it('lists attachments, output intents and standard claims', async () => {
    const fixture = await makeDocument();
    await fixture.doc.attach(bytesOf('a,b\n1,2\n'), 'données.csv', { mimeType: 'text/csv' });
    const { context, catalog } = fixture.doc;
    const profile = context.register(context.stream(makeIccProfile('Coated FOGRA39'), { N: 4 }));
    catalog.set(
      PDFName.of('OutputIntents'),
      context.obj([
        context.obj({
          S: 'GTS_PDFX',
          OutputConditionIdentifier: PDFString.of('FOGRA39'),
          DestOutputProfile: profile,
        }),
      ]),
    );
    const xmp =
      '<x:xmpmeta><rdf:Description pdfaid:part="2" pdfaid:conformance="B"/><pdfuaid:part>1</pdfuaid:part><pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion></x:xmpmeta>';
    catalog.set(
      PDFName.of('Metadata'),
      context.register(context.stream(xmp, { Type: 'Metadata', Subtype: 'XML' })),
    );
    const result = await inspectPdf(await save(fixture));
    expect(result.document?.embeddedFiles).toEqual([{ name: 'données.csv', size: 8, page: 0 }]);
    expect(result.document?.outputIntents).toEqual([
      { subtype: 'GTS_PDFX', condition: 'FOGRA39', profile: 'Coated FOGRA39' },
    ]);
    expect(result.document?.claims).toEqual({ pdfa: '2b', pdfua: '1', pdfx: 'PDF/X-4' });
    expect(result.document?.hasXmp).toBe(true);
  });

  it('refuses a damaged unencrypted file with a plain message', async () => {
    await expect(inspectPdf(bytesOf('%PDF-1.4\nnothing here at all\n%%EOF'))).rejects.toThrow(
      'This PDF is too damaged to read its structure.',
    );
  });

  it('enters a page-tree node listed more than once only once', async () => {
    // Each node lists the next twice: followed blindly, 30 levels name 2^30 pages.
    const objects = ['<< /Type /Catalog /Pages 2 0 R >>'];
    for (let node = 2; node < 32; node += 1) {
      objects.push(`<< /Type /Pages /Kids [${node + 1} 0 R ${node + 1} 0 R] /Count 2 >>`);
    }
    objects.push('<< /Type /Page /Parent 31 0 R /MediaBox [0 0 100 200] >>');
    const result = await inspectPdf(rawPdf(objects));
    expect(result.document?.pageCount).toBe(2);
  });

  it('reads a page tree that lists its own ancestor', async () => {
    const result = await inspectPdf(
      rawPdf([
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R 2 0 R] /Count 2 /MediaBox [0 0 300 400] >>',
        '<< /Type /Page /Parent 2 0 R >>',
      ]),
    );
    expect(result.document?.pageCount).toBe(1);
    expect(result.document?.pageSizes).toEqual([{ width: 300, height: 400, count: 1 }]);
  });

  it('reads a page whose /Parent is not a dictionary', async () => {
    for (const parent of ['5', '[2 0 R]', '(two)']) {
      const result = await inspectPdf(
        rawPdf([
          '<< /Type /Catalog /Pages 2 0 R >>',
          '<< /Type /Pages /Kids [3 0 R] /Count 1 /Rotate 90 >>',
          `<< /Type /Page /Parent ${parent} /MediaBox [0 0 300 400] >>`,
        ]),
      );
      expect(result.document?.pageSizes).toEqual([{ width: 300, height: 400, count: 1 }]);
    }
  });

  it('can skip the resource walk', async () => {
    const fixture = await makeDocument();
    await drawWithStandardFont(fixture);
    const result = await inspectPdf(await save(fixture), { resources: false });
    expect(result.resources).toBeNull();
    expect(result.document?.pageCount).toBe(1);
  });

  it('stops when aborted', async () => {
    const fixture = await makeDocument();
    const controller = new AbortController();
    controller.abort();
    await expect(inspectPdf(await save(fixture), { signal: controller.signal })).rejects.toThrow();
  });
});

describe('inspectPdf: resources', () => {
  it('reports a standard font that is not embedded, on every page that uses it', async () => {
    const fixture = await makeDocument(3);
    const font = await fixture.doc.embedFont('Helvetica');
    fixture.pages[0]?.drawText('a', { font });
    fixture.pages[2]?.drawText('b', { font });
    const fonts = (await inspectPdf(await save(fixture))).resources?.fonts;
    expect(fonts).toHaveLength(1);
    expect(fonts?.[0]).toMatchObject({
      baseFont: 'Helvetica',
      subtype: 'Type1',
      encoding: { kind: 'named', name: 'WinAnsiEncoding' },
      embedded: false,
      fontFile: null,
      subset: false,
      standard14: true,
      pages: [1, 3],
    });
  });

  it('reads embedded, subset, Type0 and Type3 fonts', async () => {
    const fixture = await makeDocument();
    const { context } = fixture.doc;
    const program = context.register(context.stream(new Uint8Array(10), { Subtype: 'OpenType' }));
    const descriptor = context.register(
      context.obj({ Type: 'FontDescriptor', FontFile3: program }),
    );
    const cid = context.register(
      context.obj({
        Type: 'Font',
        Subtype: 'CIDFontType0',
        BaseFont: 'ABCDEF+NotoSansCJK',
        FontDescriptor: descriptor,
      }),
    );
    const type0 = context.register(
      context.obj({
        Type: 'Font',
        Subtype: 'Type0',
        BaseFont: 'ABCDEF+NotoSansCJK',
        Encoding: 'Identity-H',
        DescendantFonts: [cid],
        ToUnicode: context.register(context.stream('x')),
      }),
    );
    const ttfFile = context.register(context.stream(new Uint8Array(5)));
    const ttf = context.register(
      context.obj({
        Type: 'Font',
        Subtype: 'TrueType',
        BaseFont: 'Arial#20Bold',
        FontDescriptor: context.obj({ FontFile2: ttfFile }),
        Encoding: context.obj({ BaseEncoding: 'WinAnsiEncoding', Differences: [32, 'space'] }),
      }),
    );
    const t3 = context.register(
      context.obj({
        Type: 'Font',
        Subtype: 'Type3',
        Resources: context.obj({
          Font: context.obj({
            Inner: context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Courier' }),
          }),
        }),
      }),
    );
    const res = fixture.pages[0]?.node.Resources();
    res?.set(PDFName.of('Font'), context.obj({ F1: type0, F2: ttf, F3: t3 }));
    const fonts = (await inspectPdf(await save(fixture))).resources?.fonts ?? [];
    const byName = Object.fromEntries(fonts.map((font) => [font.resourceName, font]));
    expect(byName.F1).toMatchObject({
      subtype: 'Type0',
      descendantSubtype: 'CIDFontType0',
      fontFile: 'OpenType',
      embedded: true,
      subset: true,
      standard14: false,
      toUnicode: true,
      encoding: { kind: 'named', name: 'Identity-H' },
    });
    expect(byName.F2).toMatchObject({
      baseFont: 'Arial Bold',
      fontFile: 'TrueType',
      encoding: { kind: 'differences', base: 'WinAnsiEncoding' },
    });
    expect(byName.F3).toMatchObject({ subtype: 'Type3', fontFile: 'Type3', embedded: true });
    expect(byName.Inner).toMatchObject({ baseFont: 'Courier', standard14: true, embedded: false });
  });

  it('describes image color spaces, including ICC, Indexed, Separation and DeviceN', async () => {
    const fixture = await makeDocument(2);
    const { context } = fixture.doc;
    const icc = context.register(
      context.stream(makeIccProfile('sRGB IEC61966-2.1'), { N: 3, Alternate: 'DeviceRGB' }),
    );
    addImage(fixture, 0, 'Rgb', {
      Width: 10,
      Height: 20,
      BitsPerComponent: 8,
      ColorSpace: 'DeviceRGB',
      Filter: 'DCTDecode',
    });
    addImage(fixture, 0, 'Cmyk', {
      Width: 1,
      Height: 1,
      BitsPerComponent: 8,
      ColorSpace: 'DeviceCMYK',
      Filter: ['ASCII85Decode', 'FlateDecode'],
    });
    addImage(fixture, 0, 'Icc', {
      Width: 2,
      Height: 2,
      BitsPerComponent: 16,
      ColorSpace: context.obj([PDFName.of('ICCBased'), icc]),
    });
    addImage(fixture, 1, 'Pal', {
      Width: 3,
      Height: 3,
      BitsPerComponent: 4,
      ColorSpace: context.obj([
        PDFName.of('Indexed'),
        PDFName.of('DeviceRGB'),
        15,
        PDFHexString.of('00'),
      ]),
    });
    addImage(fixture, 1, 'Spot', {
      Width: 4,
      Height: 4,
      BitsPerComponent: 8,
      ColorSpace: context.obj([
        PDFName.of('Separation'),
        PDFName.of('PANTONE 185 C'),
        PDFName.of('DeviceCMYK'),
        context.obj({}),
      ]),
    });
    addImage(fixture, 1, 'Duo', {
      Width: 5,
      Height: 5,
      BitsPerComponent: 8,
      ColorSpace: context.obj([
        PDFName.of('DeviceN'),
        context.obj([PDFName.of('Cyan'), PDFName.of('Gold')]),
        PDFName.of('DeviceCMYK'),
        context.obj({}),
      ]),
    });
    addImage(fixture, 1, 'Mask', { Width: 6, Height: 6, ImageMask: true });
    addImage(fixture, 1, 'Jpx', {
      Width: 7,
      Height: 7,
      Filter: 'JPXDecode',
      SMask: context.register(context.stream(new Uint8Array(1))),
    });
    const images = (await inspectPdf(await save(fixture))).resources?.images ?? [];
    expect(images.map((image) => [image.width, image.colorSpace?.family ?? null])).toEqual([
      [10, 'DeviceRGB'],
      [1, 'DeviceCMYK'],
      [2, 'ICCBased'],
      [3, 'Indexed'],
      [4, 'Separation'],
      [5, 'DeviceN'],
      [6, null],
      [7, null],
    ]);
    const [rgb, cmyk, iccImage, pal, spot, duo, mask, jpx] = images;
    expect(rgb).toMatchObject({
      height: 20,
      bitsPerComponent: 8,
      filters: ['DCTDecode'],
      pages: [1],
      storedBytes: 4,
    });
    expect(cmyk?.filters).toEqual(['ASCII85Decode', 'FlateDecode']);
    expect(cmyk?.colorSpace?.components).toBe(4);
    expect(iccImage?.colorSpace).toMatchObject({
      components: 3,
      profile: 'sRGB IEC61966-2.1',
      base: { family: 'DeviceRGB' },
    });
    expect(pal?.colorSpace).toMatchObject({
      colors: 16,
      components: 1,
      base: { family: 'DeviceRGB' },
    });
    expect(spot?.colorSpace).toMatchObject({
      colorants: ['PANTONE 185 C'],
      base: { family: 'DeviceCMYK' },
    });
    expect(duo?.colorSpace).toMatchObject({ colorants: ['Cyan', 'Gold'], components: 2 });
    expect(mask).toMatchObject({ stencilMask: true, bitsPerComponent: 1 });
    expect(jpx).toMatchObject({ masked: true, filters: ['JPXDecode'] });
  });

  it('counts an image shared by pages once, and follows forms, patterns and shadings', async () => {
    const fixture = await makeDocument(2);
    const { context } = fixture.doc;
    const image = context.register(
      context.stream(new Uint8Array(3), {
        Type: 'XObject',
        Subtype: 'Image',
        Width: 1,
        Height: 1,
        BitsPerComponent: 8,
        ColorSpace: 'DeviceGray',
      }),
    );
    const form = context.register(
      context.stream('q Q', {
        Type: 'XObject',
        Subtype: 'Form',
        Group: context.obj({ S: 'Transparency', CS: 'DeviceCMYK' }),
        Resources: context.obj({
          XObject: context.obj({ Shared: image }),
          Shading: context.obj({ Sh1: context.obj({ ShadingType: 2, ColorSpace: 'DeviceRGB' }) }),
          ColorSpace: context.obj({ CS0: context.obj([PDFName.of('Lab'), context.obj({})]) }),
        }),
      }),
    );
    fixture.pages[0]?.node.setXObject(PDFName.of('Fm'), form);
    fixture.pages[1]?.node.setXObject(PDFName.of('Direct'), image);
    // A form that draws itself must not send the walk round forever.
    const loop = context.nextRef();
    context.assign(
      loop,
      context.stream('', {
        Subtype: 'Form',
        Resources: context.obj({ XObject: context.obj({ Self: loop }) }),
      }),
    );
    fixture.pages[1]?.node.setXObject(PDFName.of('Loop'), loop);
    const resources = (await inspectPdf(await save(fixture))).resources;
    expect(resources?.images).toHaveLength(1);
    expect(resources?.images[0]?.pages).toEqual([1, 2]);
    const spaces = resources?.colorSpaces.map((use) => [
      use.source,
      use.colorSpace.family,
      use.pages,
    ]);
    expect(spaces).toEqual(
      expect.arrayContaining([
        ['group', 'DeviceCMYK', [1]],
        ['shading', 'DeviceRGB', [1]],
        ['resource', 'Lab', [1]],
      ]),
    );
    expect(resources?.truncated).toBe(false);
  });

  it('lists annotations with their flags and attached files', async () => {
    const fixture = await makeDocument();
    const { context } = fixture.doc;
    const file = context.register(
      context.stream('hello', { Type: 'EmbeddedFile', Params: context.obj({ Size: 5 }) }),
    );
    const annots = context.obj([
      context.obj({ Type: 'Annot', Subtype: 'Link', F: 4 }),
      context.obj({ Type: 'Annot', Subtype: 'Text', F: 2 }),
      context.obj({
        Type: 'Annot',
        Subtype: 'FileAttachment',
        FS: context.obj({
          Type: 'Filespec',
          UF: PDFHexString.fromText('报告.txt'),
          EF: context.obj({ F: file }),
        }),
      }),
    ]);
    fixture.pages[0]?.node.set(PDFName.of('Annots'), annots);
    const result = await inspectPdf(await save(fixture));
    expect(result.resources?.annotations).toEqual([
      { subtype: 'Link', page: 1, flags: 4, hidden: false, printable: true },
      { subtype: 'Text', page: 1, flags: 2, hidden: true, printable: false },
      { subtype: 'FileAttachment', page: 1, flags: 0, hidden: false, printable: false },
    ]);
    expect(result.document?.embeddedFiles).toEqual([{ name: '报告.txt', size: 5, page: 1 }]);
  });

  it('treats junk in resource dictionaries as absent', async () => {
    const fixture = await makeDocument();
    const res = fixture.pages[0]?.node.Resources();
    const { context } = fixture.doc;
    res?.set(PDFName.of('Font'), context.obj({ F1: 7, F2: PDFArray.withContext(context) }));
    res?.set(PDFName.of('XObject'), context.obj({ X: PDFString.of('nope') }));
    res?.set(PDFName.of('ColorSpace'), context.obj({ C: 42 }));
    const resources = (await inspectPdf(await save(fixture))).resources;
    expect(resources?.fonts).toEqual([]);
    expect(resources?.images).toEqual([]);
    expect(resources?.colorSpaces.map((use) => use.colorSpace.family)).toEqual(['Unknown']);
  });

  it('handles many pages sharing one font quickly', async () => {
    const fixture = await makeDocument(400);
    const font = await fixture.doc.embedFont('Times-Roman');
    for (const page of fixture.pages) page.drawText('x', { font });
    const started = Date.now();
    const fonts = (await inspectPdf(await save(fixture))).resources?.fonts;
    expect(fonts).toHaveLength(1);
    expect(fonts?.[0]?.pages).toHaveLength(400);
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

describe('stream limits', () => {
  it('stops decoding a stream once it expands past the limit', () => {
    const limit = LIMITS.streamBytes * 4;
    const context = PdfLib.PDFContext.create();
    // A megabyte past the limit compresses to a few kilobytes of zeros.
    const stream = context.flateStream(new Uint8Array(limit + 1024 * 1024));
    let decoded = 0;
    const counting = {
      ...PdfLib,
      decodePDFRawStream: (raw: PdfLib.PDFRawStream) => {
        const inner = PdfLib.decodePDFRawStream(raw);
        return {
          getBytes: (length: number) => {
            const bytes = inner.getBytes(length);
            decoded += bytes.length;
            return bytes;
          },
          decode: () => {
            const bytes = inner.decode();
            decoded += bytes.length;
            return bytes;
          },
        };
      },
    } as unknown as typeof PdfLib;
    const reader = new PdfReader(counting, context, false);
    expect(reader.streamBytes(stream)).toBeNull();
    expect(decoded).toBeLessThanOrEqual(limit + 64 * 1024);
    const small = context.flateStream(PdfLib.PDFString.of('x').toString().repeat(100_000));
    expect(reader.streamBytes(small)?.length).toBe(300_000);
  });
});

describe('reviewer probes', () => {
  it('does not report encryption for a plain file whose text mentions /Encrypt', async () => {
    const fixture = await makeDocument();
    // A literal string, written as plain bytes, as many producers do.
    const { context } = fixture.doc;
    context.trailerInfo.Info = context.register(
      context.obj({ Title: PDFString.of('/Encrypt << /V 2 /Length 128 >>') }),
    );
    const bytes = await fixture.doc.save({ useObjectStreams: false });
    const result = await inspectPdf(bytes);
    expect(result.encrypted).toBe(false);
    expect(result.header.encryption).toBeNull();
    expect(result.document?.title).toBe('/Encrypt << /V 2 /Length 128 >>');
  });

  it('reads the header of a large file quickly', () => {
    const bytes = new Uint8Array(64 * 1024 * 1024);
    bytes.set(bytesOf('%PDF-1.6\n'), 0);
    bytes.set(bytesOf('%%EOF\n'), bytes.length - 6);
    const started = Date.now();
    const header = readPdfHeader(bytes);
    expect(header.version).toBe('1.6');
    expect(header.revisions).toBe(1);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('formats an empty and an unsorted page list', () => {
    expect(formatPageList([])).toBe('');
    expect(formatPageList([5, 4, 3, 1])).toBe('1, 3–5');
  });
});
