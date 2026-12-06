import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  buildPptx,
  openPptx,
  placementMatrix,
  presentationToPdf,
  type DeckSpec,
  type PdfOptions,
} from './index';

const FONT_DIR = 'node_modules/pdfjs-dist/standard_fonts/';
const loadFont = async (name: string) => new Uint8Array(await readFile(`${FONT_DIR}${name}`));
const EMU = 12_700;

type TextItem = { str: string; x: number; y: number };

async function pagesText(bytes: Uint8Array): Promise<TextItem[][]> {
  // eslint-disable-next-line no-restricted-syntax -- Node cannot start the vendor loader's browser worker.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
  const pages: TextItem[][] = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const content = await (await pdf.getPage(number)).getTextContent();
    pages.push(
      content.items.flatMap((item) =>
        'str' in item && item.str.trim() !== ''
          ? [{ str: item.str, x: item.transform[4] as number, y: item.transform[5] as number }]
          : [],
      ),
    );
  }
  return pages;
}

const joined = (items: TextItem[]) => items.map((item) => item.str).join(' ');

function textBox(text: string, x: number, y: number, rPr = ''): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="10" name="T"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x * EMU}" y="${y * EMU}"/><a:ext cx="${300 * EMU}" cy="${40 * EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="2000"${rPr}/><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`;
}

const title = (text: string) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`;

const base = (extra: Partial<PdfOptions> = {}): Omit<PdfOptions, 'slides'> => ({
  notes: 'none',
  notesHeading: (slide) => `Notes on slide ${slide}`,
  loadFont,
  ...extra,
});

async function convert(spec: DeckSpec, options: Partial<PdfOptions> = {}) {
  const presentation = await openPptx(await buildPptx(spec));
  const slides =
    options.slides ?? Array.from({ length: presentation.slideCount }, (_, index) => index);
  return presentationToPdf(presentation, { ...base(options), slides });
}

// A 1 × 1 PNG, byte for byte.
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC',
  ),
  (character) => character.charCodeAt(0),
);

describe('presentationToPdf', () => {
  it('makes one page per slide at the slide size, with selectable text where the slide puts it', async () => {
    const result = await convert({
      width: 9_144_000,
      height: 6_858_000,
      slides: [
        { shapes: textBox('Hello world', 100, 50) },
        {
          shapes:
            title('Inherited title') +
            textBox('Ünïcödé Ελληνικά Кириллица', 20, 400, ' b="1" i="1"'),
        },
      ],
    });
    expect(result.pages).toBe(2);
    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 720, height: 540 });
    const [first, second] = await pagesText(result.bytes);
    expect(joined(first ?? [])).toBe('Hello world');
    // 20 pt text at the top of a box 50 pt from the top: baseline about 18 pt lower.
    expect(first?.[0]?.x).toBeCloseTo(100, 0);
    expect(first?.[0]?.y).toBeCloseTo(540 - 50 - 18.1, 0);
    expect(joined(second ?? [])).toContain('Inherited title');
    expect(joined(second ?? [])).toContain('Ünïcödé Ελληνικά Кириллица');
    expect(result.slides.map((slide) => slide.slide)).toEqual([1, 2]);
    expect(result.missing).toEqual([]);
  });

  it('converts only the chosen slides, in the order given', async () => {
    const result = await convert(
      { slides: ['one', 'two', 'three'].map((text) => ({ shapes: textBox(text, 10, 10) })) },
      { slides: [2, 0] },
    );
    expect((await pagesText(result.bytes)).map(joined)).toEqual(['three', 'one']);
  });

  it('adds speaker notes after each slide, or all at the end', async () => {
    const spec: DeckSpec = {
      slides: [
        { shapes: textBox('First', 10, 10), notes: ['Say hello', 'Then pause'] },
        { shapes: textBox('Second', 10, 10) },
        { shapes: textBox('Third', 10, 10), notes: ['Wrap up'] },
      ],
    };
    const after = await convert(spec, { notes: 'after' });
    expect((await pagesText(after.bytes)).map(joined)).toEqual([
      'First',
      'Notes on slide 1 Say hello Then pause',
      'Second',
      'Third',
      'Notes on slide 3 Wrap up',
    ]);
    const end = await convert(spec, { notes: 'end' });
    expect((await pagesText(end.bytes)).map(joined)).toEqual([
      'First',
      'Second',
      'Third',
      'Notes on slide 1 Say hello Then pause',
      'Notes on slide 3 Wrap up',
    ]);
    const none = await convert(spec);
    expect(none.pages).toBe(3);
  });

  it('runs long notes over as many pages as they need', async () => {
    const long = Array.from(
      { length: 200 },
      (_, index) => `Note line ${index + 1} with a few more words`,
    );
    const result = await convert({ slides: [{ shapes: '', notes: long }] }, { notes: 'after' });
    expect(result.pages).toBeGreaterThan(3);
    const text = (await pagesText(result.bytes)).map(joined).join(' ');
    expect(text).toContain('Note line 1 with');
    expect(text).toContain('Note line 200 with');
  });

  it('draws pictures, shapes and tables, and counts what it leaves out', async () => {
    const picture = `<p:pic><p:nvPicPr><p:cNvPr id="4" name="P"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId5"/><a:srcRect l="10000"/></p:blipFill><p:spPr><a:xfrm rot="2700000"><a:off x="0" y="0"/><a:ext cx="${100 * EMU}" cy="${50 * EMU}"/></a:xfrm></p:spPr></p:pic>`;
    const gif = `<p:pic><p:nvPicPr><p:cNvPr id="5" name="G"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId6"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${100 * EMU}" cy="${50 * EMU}"/></a:xfrm></p:spPr></p:pic>`;
    const arrow = `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="6" name="L"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm flipV="1"><a:off x="0" y="0"/><a:ext cx="${100 * EMU}" cy="${100 * EMU}"/></a:xfrm><a:prstGeom prst="straightConnector1"><a:avLst/></a:prstGeom><a:ln w="12700"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill><a:tailEnd type="triangle"/></a:ln></p:spPr></p:cxnSp>`;
    const table = `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="7" name="T"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${200 * EMU}" y="${200 * EMU}"/><a:ext cx="${200 * EMU}" cy="${40 * EMU}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr><a:tableStyleId>{00000000-0000-0000-0000-000000000000}</a:tableStyleId></a:tblPr><a:tblGrid><a:gridCol w="${100 * EMU}"/><a:gridCol w="${100 * EMU}"/></a:tblGrid><a:tr h="${20 * EMU}"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Cell A</a:t></a:r></a:p></a:txBody><a:tcPr/></a:tc><a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Cell B</a:t></a:r></a:p></a:txBody><a:tcPr/></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    const gifBytes = new TextEncoder().encode('GIF89a-not-really');
    const spec: DeckSpec = {
      slides: [
        {
          shapes: picture + gif + arrow + table,
          rels: { rId5: ['image', '../media/a.png'], rId6: ['image', '../media/b.gif'] },
        },
      ],
      parts: { 'ppt/media/a.png': PNG, 'ppt/media/b.gif': gifBytes },
    };
    const result = await convert(spec);
    expect(joined((await pagesText(result.bytes))[0] ?? [])).toBe('Cell A Cell B');
    expect(result.slides[0]?.features).toMatchObject({ otherPicture: 1, tableStyle: 1 });

    // With a converter, the GIF is drawn too.
    const converted: Uint8Array[] = [];
    const withConverter = await convert(spec, {
      convertImage: async (bytes, format) => {
        expect(format).toBe('gif');
        converted.push(bytes);
        return PNG;
      },
    });
    expect(converted).toHaveLength(1);
    expect(withConverter.slides[0]?.features.otherPicture).toBeUndefined();
  });

  it('counts a damaged picture and still makes the PDF', async () => {
    const broken = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]);
    const picture = `<p:pic><p:nvPicPr><p:cNvPr id="4" name="P"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId5"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${100 * EMU}" cy="${50 * EMU}"/></a:xfrm></p:spPr></p:pic>`;
    const result = await convert({
      slides: [
        {
          shapes: picture + textBox('still here', 0, 100),
          rels: { rId5: ['image', '../media/a.png'] },
        },
      ],
      parts: { 'ppt/media/a.png': broken },
    });
    expect(result.slides[0]?.features.damagedPicture).toBe(1);
    expect(joined((await pagesText(result.bytes))[0] ?? [])).toBe('still here');
  });

  it('lists characters the font lacks instead of failing, and refuses scripts it cannot shape', async () => {
    const result = await convert({ slides: [{ shapes: textBox('Price 漢字 ok', 0, 0) }] });
    expect(result.missing).toEqual(['漢', '字']);
    expect(joined((await pagesText(result.bytes))[0] ?? [])).toMatch(/^Price\s+ok$/);
    await expect(convert({ slides: [{ shapes: textBox('مرحبا', 0, 0) }] })).rejects.toThrow(
      /Arabic/,
    );
  });

  it('reports the embedded fonts of the deck', async () => {
    const result = await convert({
      slides: [{ shapes: '' }],
      presentationExtra:
        '<p:embeddedFontLst><p:embeddedFont><p:font typeface="Brand"/></p:embeddedFont></p:embeddedFontLst>',
    });
    expect(result.deck).toEqual({ embeddedFont: 1 });
  });

  it('reports progress, can be cancelled, and refuses selections over the limit', async () => {
    const spec: DeckSpec = {
      slides: Array.from({ length: 4 }, (_, index) => ({ shapes: textBox(`S${index}`, 0, 0) })),
    };
    const progress: number[] = [];
    await convert(spec, { onProgress: (fraction) => progress.push(fraction) });
    expect(progress).toEqual([0.25, 0.5, 0.75, 1]);
    const controller = new AbortController();
    controller.abort();
    await expect(convert(spec, { signal: controller.signal })).rejects.toThrow();
    await expect(convert(spec, { slides: Array.from({ length: 1001 }, () => 0) })).rejects.toThrow(
      /At most 1,000 slides/,
    );
    await expect(convert(spec, { slides: [] })).rejects.toThrow(/no slides/);
  });

  it('turns a box about its centre', () => {
    // A 100 × 50 box at (10, 20) on a 200-point-high page, turned 90° clockwise: its
    // own bottom-left corner lands at the top-left of the upright 50 × 100 result.
    const [a, b, c, d, e, f] = placementMatrix(
      { x: 10, y: 20, width: 100, height: 50 },
      90,
      false,
      false,
      200,
    );
    const apply = (x: number, y: number) =>
      [a * x + c * y + e, b * x + d * y + f].map((value) => Math.round(value * 1000) / 1000);
    expect(apply(0, 0)).toEqual([35, 205]);
    expect(apply(100, 50)).toEqual([85, 105]);
    const [, , , , e0, f0] = placementMatrix(
      { x: 10, y: 20, width: 100, height: 50 },
      0,
      false,
      false,
      200,
    );
    expect([e0, f0]).toEqual([10, 130]);
  });
});
