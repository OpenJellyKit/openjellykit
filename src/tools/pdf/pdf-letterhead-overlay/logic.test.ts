import { unzlibSync } from 'fflate';
import {
  degrees,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  type PDFRef,
  rgb,
  StandardFonts,
} from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { Options } from './options';
import {
  apply,
  applyLetterhead,
  displayMatrix,
  invert,
  multiply,
  outputName,
  pagesFor,
  placementMatrix,
  type Matrix,
} from './logic';
import meta from './meta';

const options: Options = { layer: 'under', pages: 'all', placement: 'fit' };

function close(actual: [number, number], expected: [number, number]) {
  expect(actual[0]).toBeCloseTo(expected[0], 6);
  expect(actual[1]).toBeCloseTo(expected[1], 6);
}

/** Where a page-space point appears on the displayed page. */
function shown(
  point: [number, number],
  box: { x: number; y: number; width: number; height: number },
  rotation: 0 | 90 | 180 | 270,
) {
  return apply(displayMatrix(rotation, box.width, box.height), point[0] - box.x, point[1] - box.y);
}

describe('matrices', () => {
  it('multiplies in the order applied, and inverts', () => {
    const scale: Matrix = [2, 0, 0, 3, 0, 0];
    const move: Matrix = [1, 0, 0, 1, 10, 20];
    expect(apply(multiply(scale, move), 1, 1)).toEqual([12, 23]);
    expect(apply(multiply(move, scale), 1, 1)).toEqual([22, 63]);
    const m: Matrix = [0, -1, 1, 0, 5, 7];
    const back = multiply(m, invert(m));
    back.forEach((value, i) => expect(value).toBeCloseTo([1, 0, 0, 1, 0, 0][i]!, 9));
  });

  it('shows a rotated page the way readers do', () => {
    // A portrait sheet 100 × 200 turned 90° clockwise shows 200 wide, 100 high,
    // and its top-left corner moves to the top right.
    expect(apply(displayMatrix(90, 100, 200), 0, 200)).toEqual([200, 100]);
    expect(apply(displayMatrix(90, 100, 200), 0, 0)).toEqual([0, 100]);
    expect(apply(displayMatrix(180, 100, 200), 0, 0)).toEqual([100, 200]);
    expect(apply(displayMatrix(270, 100, 200), 0, 0)).toEqual([200, 0]);
    expect(apply(displayMatrix(270, 100, 200), 100, 200)).toEqual([0, 100]);
  });
});

describe('placementMatrix', () => {
  const letter = { x: 0, y: 0, width: 612, height: 792 };

  it('is the identity for a letterhead the same size as an upright page', () => {
    expect(
      placementMatrix(
        { width: 612, height: 792, rotation: 0 },
        { box: letter, rotation: 0 },
        'fit',
      ),
    ).toEqual([1, 0, 0, 1, 0, 0]);
  });

  it('moves with a crop box that does not start at the origin', () => {
    const m = placementMatrix(
      { width: 612, height: 792, rotation: 0 },
      { box: { x: 30, y: -40, width: 612, height: 792 }, rotation: 0 },
      'stretch',
    );
    expect(m).toEqual([1, 0, 0, 1, 30, -40]);
  });

  it('fits an A4 letterhead on a Letter page, centred, keeping proportions', () => {
    const m = placementMatrix(
      { width: 595.28, height: 841.89, rotation: 0 },
      { box: letter, rotation: 0 },
      'fit',
    );
    const k = 792 / 841.89;
    expect(m[0]).toBeCloseTo(k, 9);
    expect(m[3]).toBeCloseTo(k, 9);
    close(apply(m, 0, 841.89), [(612 - 595.28 * k) / 2, 792]);
  });

  it('stretches to fill and pins actual size to the top left', () => {
    const stretch = placementMatrix(
      { width: 100, height: 50, rotation: 0 },
      { box: letter, rotation: 0 },
      'stretch',
    );
    close(apply(stretch, 100, 50), [612, 792]);
    close(apply(stretch, 0, 0), [0, 0]);
    const actual = placementMatrix(
      { width: 100, height: 50, rotation: 0 },
      { box: letter, rotation: 0 },
      'actual',
    );
    close(apply(actual, 0, 50), [0, 792]);
    close(apply(actual, 100, 0), [100, 742]);
  });

  it('keeps the letterhead upright on a page its file turns 90°', () => {
    // A landscape media box turned 90° shows as a portrait page.
    const box = { x: 0, y: 0, width: 792, height: 612 };
    for (const rotation of [90, 180, 270] as const) {
      const sheetBox = rotation === 180 ? letter : box;
      const m = placementMatrix(
        { width: 612, height: 792, rotation: 0 },
        { box: sheetBox, rotation },
        'fit',
      );
      // The letterhead's top-left corner appears at the displayed top left,
      // and its bottom-right at the displayed bottom right.
      close(shown(apply(m, 0, 792), sheetBox, rotation), [0, 792]);
      close(shown(apply(m, 612, 0), sheetBox, rotation), [612, 0]);
    }
  });

  it('shows a letterhead its own file turns, upright', () => {
    // The letterhead's media box is landscape and turned 270°: it shows portrait.
    const m = placementMatrix(
      { width: 792, height: 612, rotation: 270 },
      { box: letter, rotation: 0 },
      'fit',
    );
    // Its displayed top-left is its own (792, 612) corner under 270°.
    const topLeft = apply(invert(displayMatrix(270, 792, 612)), 0, 792);
    close(apply(m, topLeft[0], topLeft[1]), [0, 792]);
  });
});

describe('pagesFor', () => {
  it('chooses every page, the first, or the rest', () => {
    expect(pagesFor(4, 'all')).toEqual([0, 1, 2, 3]);
    expect(pagesFor(4, 'first')).toEqual([0]);
    expect(pagesFor(4, 'rest')).toEqual([1, 2, 3]);
    expect(pagesFor(1, 'rest')).toEqual([]);
  });
});

async function letterheadPdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.HelveticaBold);
  const page = document.addPage([595.28, 841.89]);
  page.drawRectangle({ x: 0, y: 780, width: 595.28, height: 61.89, color: rgb(0.1, 0.3, 0.6) });
  page.drawText('Acme Ltd', { x: 40, y: 800, size: 20, font, color: rgb(1, 1, 1) });
  document.addPage([100, 100]);
  return document.save();
}

async function documentPdf(pageCount = 3): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pageCount; i += 1) {
    const page = document.addPage([612, 792]);
    page.drawText(`Body text, page ${i + 1} — café`, { x: 72, y: 600, size: 12, font });
  }
  return document.save();
}

function streamText(document: PDFDocument, ref: PDFRef): string {
  const stream = document.context.lookup(ref);
  if (!(stream instanceof PDFRawStream)) throw new Error('expected a stream');
  const bytes = stream.dict.get(PDFName.of('Filter'))
    ? unzlibSync(stream.contents)
    : stream.contents;
  return new TextDecoder().decode(bytes);
}

function contentRefs(document: PDFDocument, index: number): PDFRef[] {
  const contents = document.getPage(index).node.Contents();
  if (!(contents instanceof PDFArray)) throw new Error('expected an array');
  return contents.asArray() as PDFRef[];
}

function xObjectCount(document: PDFDocument, index: number): number {
  return (
    document.getPage(index).node.Resources()?.lookup(PDFName.of('XObject'), PDFDict)?.keys()
      .length ?? 0
  );
}

describe('applyLetterhead', () => {
  it('draws the letterhead first, behind the text, on every page', async () => {
    const done: number[] = [];
    const output = await applyLetterhead(
      { name: 'letter.pdf', data: await documentPdf() },
      { name: 'head.pdf', data: await letterheadPdf() },
      options,
      { onPage: (n) => done.push(n) },
    );
    expect(done).toEqual([1, 2, 3]);
    const document = await PDFDocument.load(output);
    expect(document.getPageCount()).toBe(3);
    for (let index = 0; index < 3; index += 1) {
      const refs = contentRefs(document, index);
      expect(streamText(document, refs[0]!)).toMatch(/^q\s[\s\S]*cm\s+\/Letterhead-?\d*\s+Do\s+Q/);
      expect(streamText(document, refs[refs.length - 1]!)).not.toMatch(/Letterhead/);
      expect(xObjectCount(document, index)).toBe(1);
    }
  });

  it('draws in front when asked, and only on the chosen pages', async () => {
    const output = await applyLetterhead(
      { name: 'letter.pdf', data: await documentPdf() },
      { name: 'head.pdf', data: await letterheadPdf() },
      { layer: 'over', pages: 'rest', placement: 'stretch' },
    );
    const document = await PDFDocument.load(output);
    expect(xObjectCount(document, 0)).toBe(0);
    for (const index of [1, 2]) {
      const refs = contentRefs(document, index);
      expect(streamText(document, refs[refs.length - 1]!)).toMatch(/\/Letterhead-?\d*\s+Do/);
      expect(streamText(document, refs[0]!)).not.toMatch(/Letterhead/);
    }
  });

  it('embeds the letterhead once however many pages use it', async () => {
    const output = await applyLetterhead(
      { name: 'a.pdf', data: await documentPdf(60) },
      { name: 'h.pdf', data: await letterheadPdf() },
      options,
    );
    const document = await PDFDocument.load(output);
    const forms = new Set<string>();
    for (let index = 0; index < 60; index += 1) {
      const xobjects = document
        .getPage(index)
        .node.Resources()
        ?.lookup(PDFName.of('XObject'), PDFDict);
      for (const value of xobjects?.values() ?? []) forms.add(String(value));
    }
    expect(forms.size).toBe(1);
  });

  it('works on a page with no content at all', async () => {
    const blank = await PDFDocument.create();
    blank.addPage([612, 792]);
    const output = await applyLetterhead(
      { name: 'blank.pdf', data: await blank.save() },
      { name: 'head.pdf', data: await letterheadPdf() },
      options,
    );
    const document = await PDFDocument.load(output);
    expect(streamText(document, contentRefs(document, 0)[0]!)).toMatch(/Do/);
  });

  it('keeps rotated pages rotated', async () => {
    const source = await PDFDocument.create();
    source.addPage([792, 612]).setRotation(degrees(90));
    const output = await applyLetterhead(
      { name: 'turned.pdf', data: await source.save() },
      { name: 'head.pdf', data: await letterheadPdf() },
      options,
    );
    expect((await PDFDocument.load(output)).getPage(0).getRotation().angle).toBe(90);
  });

  it('refuses “All but the first” on a one-page document', async () => {
    await expect(
      applyLetterhead(
        { name: 'a.pdf', data: await documentPdf(1) },
        { name: 'h.pdf', data: await letterheadPdf() },
        { ...options, pages: 'rest' },
      ),
    ).rejects.toThrow(
      'This document has only one page, so “All but the first” leaves nothing to do.',
    );
  });

  it('refuses a blank letterhead page, naming the file', async () => {
    const blank = await PDFDocument.create();
    blank.addPage([595, 842]);
    await expect(
      applyLetterhead(
        { name: 'letter.pdf', data: await documentPdf(1) },
        { name: 'empty.pdf', data: await blank.save() },
        options,
      ),
    ).rejects.toThrow('The first page of empty.pdf is blank.');
  });

  it('names the file it cannot read', async () => {
    await expect(
      applyLetterhead(
        { name: 'letter.pdf', data: await documentPdf(1) },
        { name: 'logo.png', data: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) },
        options,
      ),
    ).rejects.toThrow('logo.png');
  });
});

describe('outputName', () => {
  it('names the result after the document', () => {
    expect(outputName('Offer letter.pdf')).toBe('Offer letter-letterhead.pdf');
    expect(outputName('Ünïcødé 📄.pdf')).toBe('Ünïcødé 📄-letterhead.pdf');
  });
});

describe('copy', () => {
  it('points to the arrows the file list has for reordering, not to dragging', () => {
    const copy = JSON.stringify(meta).toLowerCase();
    expect(copy).not.toContain('drag the files');
    expect(copy).toContain('arrows');
  });
});
