import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { FontFact, PdfInspection } from '@/engines/pdf-inspect';
import type { Readout } from '@/lib/readout';
import { buildReadout, embeddingLabel, encodingLabel, fontType, inspectFonts } from './logic';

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
    expect(notes(readout).some((text) => text.startsWith('1 font has no Unicode map'))).toBe(true);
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
    expect(notes(readout)).toContain('The table shows the first 500 of 5000 fonts, in name order.');
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('5000');
  });
});
