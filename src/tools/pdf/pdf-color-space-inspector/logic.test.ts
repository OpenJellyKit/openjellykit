import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { ColorSpaceFact, ImageFact, PdfInspection } from '@/engines/pdf-inspect';
import type { Readout } from '@/lib/readout';
import { buildReadout, colorSpaceLabel, imageColorLabel, inspectColors } from './logic';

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
