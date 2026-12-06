import {
  PDFArray,
  PDFContentStream,
  PDFDocument,
  PDFName,
  PDFRawStream,
  StandardFonts,
  decodePDFRawStream,
  degrees,
} from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  MAX_STRETCH,
  MIN_STRETCH,
  fitWord,
  invisibleText,
  writeInvisibleText,
  type InvisibleWord,
} from './index';

type Item = { str: string; transform: number[]; width: number };

/** Every text item pdf.js reads from a page: the same reader the site uses, in its Node build. */
async function textItems(bytes: Uint8Array, pageNumber = 1): Promise<Item[]> {
  // eslint-disable-next-line no-restricted-syntax -- Node cannot start the vendor loader's browser worker.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
  try {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    return content.items.filter(
      (item): item is Item & typeof item => 'str' in item && item.str !== '',
    );
  } finally {
    await pdf.loadingTask.destroy();
  }
}

/** The page's content streams, decoded and joined. */
function contentOf(document: PDFDocument, index = 0): string {
  const page = document.getPage(index);
  page.node.normalize();
  const contents = page.node.Contents();
  if (!(contents instanceof PDFArray)) return '';
  const refs = contents.asArray();
  return refs
    .map((ref) => {
      const stream = document.context.lookup(ref);
      if (stream instanceof PDFRawStream)
        return Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1');
      if (stream instanceof PDFContentStream)
        return Buffer.from(stream.getUnencodedContents()).toString('latin1');
      return '';
    })
    .join('\n');
}

function word(
  text: string,
  x: number,
  y: number,
  extra: Partial<InvisibleWord> = {},
): InvisibleWord {
  return { text, x, y, angle: 0, width: 100, height: 20, ...extra };
}

describe('invisibleText', () => {
  it('keeps text the standard font can write, composed and trimmed', () => {
    expect(invisibleText('Hello')).toBe('Hello');
    expect(invisibleText('  café\u0007 ')).toBe('café');
    expect(invisibleText('café')).toBe('café');
    expect(invisibleText('“quoted” — 12 €')).toBe('“quoted” — 12 €');
    expect(invisibleText('½')).toBe('½');
  });

  it('falls back to the compatibility form only when that is needed', () => {
    expect(invisibleText('ﬁnd')).toBe('find');
    expect(invisibleText('ＡＢＣ')).toBe('ABC');
  });

  it('gives up rather than writing other characters', () => {
    expect(invisibleText('Привет')).toBeNull();
    expect(invisibleText('שלום')).toBeNull();
    expect(invisibleText('naïve żółw')).toBeNull();
    expect(invisibleText('🙂')).toBeNull();
    expect(invisibleText('')).toBeNull();
    expect(invisibleText(' \n\t')).toBeNull();
  });
});

describe('fitWord', () => {
  it('sizes the font to the height and stretches it to the width', () => {
    // An advance of 2.5 em at size 1, a font 1.25 em tall: 20 points tall is size 16,
    // whose natural advance of 40 points is stretched to 100: 250 %.
    expect(fitWord(2.5, 1.25, { width: 100, height: 20 })).toEqual({ size: 16, stretch: 250 });
    expect(fitWord(2.5, 1.25, { width: 20, height: 20 })).toEqual({ size: 16, stretch: 50 });
  });

  it('refuses what has no size and keeps the stretch within bounds', () => {
    expect(fitWord(0, 1, { width: 10, height: 10 })).toBeNull();
    expect(fitWord(1, 1, { width: 0, height: 10 })).toBeNull();
    expect(fitWord(1, 1, { width: 10, height: -1 })).toBeNull();
    expect(fitWord(Number.NaN, 1, { width: 10, height: 10 })).toBeNull();
    expect(fitWord(1, 1, { width: 1e9, height: 1 })?.stretch).toBe(MAX_STRETCH);
    expect(fitWord(1, 1, { width: 1e-9, height: 1 })?.stretch).toBe(MIN_STRETCH);
  });
});

describe('writeInvisibleText', () => {
  it('writes words that read back as text, where they were placed, spanning their width', async () => {
    const document = await PDFDocument.create();
    document.addPage([612, 792]);
    const report = await writeInvisibleText(document, 0, [
      word('Invoice ', 72, 700, { width: 120, height: 24 }),
      word('20417', 192, 700, { width: 80, height: 24 }),
      word('total', 72, 650, { width: 60, height: 12 }),
    ]);
    expect(report).toEqual({ written: 3, leftOut: 0, characters: [] });
    expect(contentOf(document)).toMatch(/BT\s+3 Tr/);

    const items = await textItems(await document.save());
    // The trailing space is part of the first word's advance, so a reader joins the
    // two words of the line into one phrase, as printed.
    expect(items.map((item) => item.str)).toEqual(['Invoice 20417', 'total']);
    const [first, second] = items;
    expect(first?.transform[4]).toBeCloseTo(72, 3);
    expect(first?.transform[5]).toBeCloseTo(700, 3);
    expect(first?.width).toBeCloseTo(200, 1);
    expect(second?.transform[4]).toBeCloseTo(72, 3);
    expect(second?.transform[5]).toBeCloseTo(650, 3);
    expect(second?.width).toBeCloseTo(60, 1);

    // The font is sized so that ascender to descender is the height given.
    const helvetica = await document.embedFont(StandardFonts.Helvetica);
    const size = Math.hypot(first?.transform[2] ?? 0, first?.transform[3] ?? 0);
    expect(helvetica.heightAtSize(size)).toBeCloseTo(24, 2);
  });

  it('turns words with the angle given', async () => {
    const document = await PDFDocument.create();
    document.addPage([612, 792]);
    await writeInvisibleText(document, 0, [word('Up', 300, 100, { angle: 90, width: 50 })]);
    const [item] = await textItems(await document.save());
    expect(item?.str).toBe('Up');
    const [a = 0, b = 0, , , e, f] = item?.transform ?? [];
    expect(Math.abs(a)).toBeLessThan(1e-6);
    expect(b).toBeGreaterThan(0);
    expect(e).toBeCloseTo(300, 3);
    expect(f).toBeCloseTo(100, 3);
    expect(item?.width).toBeCloseTo(50, 1);
  });

  it('leaves out what the standard font cannot hold, and names the characters', async () => {
    const document = await PDFDocument.create();
    document.addPage([612, 792]);
    const before = contentOf(document);
    const report = await writeInvisibleText(document, 0, [
      word('Привет', 72, 700),
      word('мир', 72, 650),
      word('\u0000', 72, 600),
    ]);
    expect(report).toEqual({
      written: 0,
      leftOut: 2,
      characters: ['П', 'р', 'и', 'в', 'е', 'т', 'м'],
    });
    // Nothing written means the page is not touched at all.
    expect(contentOf(document)).toBe(before);
  });

  it('skips words whose numbers are not usable', async () => {
    const document = await PDFDocument.create();
    document.addPage([612, 792]);
    const report = await writeInvisibleText(document, 0, [
      word('nan', Number.NaN, 1),
      word('inf', 1, Number.POSITIVE_INFINITY),
      word('flat', 1, 1, { height: 0 }),
      word('narrow', 1, 1, { width: -5 }),
      word('ok', 10, 10),
    ]);
    expect(report.written).toBe(1);
    expect((await textItems(await document.save())).map((item) => item.str)).toEqual(['ok']);
  });

  it('is not moved by page content that leaves the coordinate system changed', async () => {
    const document = await PDFDocument.create();
    const page = document.addPage([612, 792]);
    // Content that scales everything after it and never restores the state.
    const stream = document.context.register(
      document.context.flateStream('2 0 0 2 0 0 cm 0 0 10 10 re f'),
    );
    page.node.set(PDFName.of('Contents'), stream);
    page.node.normalize();
    await writeInvisibleText(document, 0, [word('Fixed', 100, 200)]);
    await writeInvisibleText(document, 0, [word('Again', 100, 300)]);
    const items = await textItems(await document.save());
    expect(items.map((item) => [item.str, item.transform[4], item.transform[5]])).toEqual([
      ['Fixed', 100, 200],
      ['Again', 100, 300],
    ]);
    // Wrapped once, however often the page is written to: q, the old content, Q, the text.
    document.getPage(0).node.normalize();
    const contents = document.getPage(0).node.Contents();
    expect(contents instanceof PDFArray ? contents.size() : 0).toBe(4);
  });

  it('keeps the page rotation and every other page alone', async () => {
    const document = await PDFDocument.create();
    document.addPage([612, 792]).setRotation(degrees(90));
    document.addPage([300, 300]);
    await writeInvisibleText(document, 0, [word('Turned', 50, 50)]);
    const saved = await PDFDocument.load(await document.save());
    expect(saved.getPage(0).getRotation().angle).toBe(90);
    expect(contentOf(saved, 1)).toBe('');
  });
});

describe('writeInvisibleText with hostile text and real files', () => {
  it('never lets recognised text break out of its string', async () => {
    const document = await PDFDocument.create();
    document.addPage([612, 792]);
    const long = `${'W'.repeat(999)})`;
    const report = await writeInvisibleText(document, 0, [
      word('(a)', 72, 700),
      word('back\\slash', 72, 670),
      word(') Tj ET BT (', 72, 640),
      word('bell\u0007and\r\nbreak', 72, 610),
      word('\\) 0 0 m', 72, 580),
      word(long, 72, 550, { width: 500 }),
    ]);
    expect(report).toEqual({ written: 6, leftOut: 0, characters: [] });
    // Strings are written in hex: nothing in them can end the string or add an operator.
    expect(contentOf(document)).not.toMatch(/\(a\)|Tj ET BT|0 0 m/);
    const saved = await document.save();
    const items = await textItems(saved);
    expect(items.map((item) => item.str)).toEqual([
      '(a)',
      'back\\slash',
      ') Tj ET BT (',
      expect.stringMatching(/^bell and\s+break$/),
      '\\) 0 0 m',
      long,
    ]);
    // Every word is still invisible: one text object, render mode 3, and nothing else drawn.
    const content = contentOf(await PDFDocument.load(saved));
    expect(content.match(/\bBT\b/g)).toHaveLength(1);
    expect(content).toMatch(/BT\s+3 Tr/);
  });

  it('places words on a loaded page whose content streams, an array, leave the state changed', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const first = source.context.register(source.context.flateStream('2 0 0 2 0 0 cm'));
    const second = source.context.register(
      source.context.flateStream('1 0 0 1 30 40 cm 0 0 5 5 re f'),
    );
    page.node.set(PDFName.of('Contents'), source.context.obj([first, second]));
    const loaded = await PDFDocument.load(await source.save());

    await writeInvisibleText(loaded, 0, [word('Ledger', 100, 200)]);
    const saved = await loaded.save();
    const items = await textItems(saved);
    expect(items.map((item) => [item.str, item.transform[4], item.transform[5]])).toEqual([
      ['Ledger', 100, 200],
    ]);
    // As written, without pdf-lib's own wrapping on reading: the original streams,
    // unchanged and in order, with every state they save restored before the text.
    const reread = await PDFDocument.load(saved);
    const contents = reread.getPage(0).node.Contents();
    const streams = (contents instanceof PDFArray ? contents.asArray() : []).map((ref) => {
      const stream = reread.context.lookup(ref);
      return stream instanceof PDFRawStream
        ? Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1').trim()
        : '';
    });
    const at = streams.indexOf('2 0 0 2 0 0 cm');
    expect(streams[at + 1]).toBe('1 0 0 1 30 40 cm 0 0 5 5 re f');
    const before = streams.slice(0, at).join(' ');
    const after = streams.slice(at + 2);
    expect(before).toMatch(/^(q\s*)+$/);
    const opened = before.match(/q/g)?.length ?? 0;
    const text = after.findIndex((stream) => stream.includes('BT'));
    expect(after.slice(0, text).join(' ')).toBe(Array(opened).fill('Q').join(' '));
    expect(after[text]).toMatch(/^q\s+BT\s+3 Tr[\s\S]*ET\s+Q$/);
  });

  it('places words on a page whose content is an indirect array, or missing', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const stream = source.context.register(source.context.flateStream('3 0 0 3 0 0 cm'));
    page.node.set(PDFName.of('Contents'), source.context.register(source.context.obj([stream])));
    const empty = source.addPage([300, 300]);
    empty.node.delete(PDFName.of('Contents'));
    const loaded = await PDFDocument.load(await source.save());
    await writeInvisibleText(loaded, 0, [word('Indirect', 50, 60)]);
    await writeInvisibleText(loaded, 1, [word('Blank', 20, 30)]);
    const saved = await loaded.save();
    expect((await textItems(saved, 1)).map((item) => [item.str, item.transform[4]])).toEqual([
      ['Indirect', 50],
    ]);
    expect((await textItems(saved, 2)).map((item) => [item.str, item.transform[4]])).toEqual([
      ['Blank', 20],
    ]);
  });
});
