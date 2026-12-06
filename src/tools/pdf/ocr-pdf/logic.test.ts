import { crc32, deflateSync } from 'node:zlib';
import { PDFDocument, PDFName, PDFRawStream, StandardFonts, degrees } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { openPdf, savePdf } from '@/engines/pdf-pages';
import { extractPdfText } from '@/engines/pdf-text';
import { writeInvisibleText, type InvisibleWord } from '@/engines/pdf-text-overlay';
import { ToolError } from '@/lib/errors';
import {
  MAX_PAGES,
  MAX_WORDS_PER_PAGE,
  TARGET_DPI,
  checkFoundWords,
  checkPageCount,
  choosePages,
  hasSignatures,
  hasTextLayer,
  outputName,
  overallProgress,
  pageList,
  pageView,
  placeWords,
  readBox,
  readRecognition,
  renderPlan,
  resultReadout,
  scanPdfFromImage,
  textLayerCharacters,
  viewBox,
  type OcrLine,
  type PageView,
  type RunSummary,
} from './logic';

// The site loads pdf.js from its own vendor folder in a browser worker; these
// tests read files back with the build of the same package that runs in Node.
vi.mock('@/lib/vendor/pdfjs', () => ({
  openPdf: async (data: Uint8Array | ArrayBuffer) => {
    // eslint-disable-next-line no-restricted-syntax -- Node cannot start the vendor loader's browser worker.
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    return pdfjs.getDocument({
      data: data instanceof Uint8Array ? data : new Uint8Array(data),
      useSystemFonts: false,
    }).promise;
  },
}));

/** A real grey PNG, built here so the tests need no binary fixture. */
function grayPng(width: number, height: number): Uint8Array {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 0, 0, 0, 0], 8);
  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) rows[y * (width + 1) + 1 + x] = (x * 7 + y * 13) % 256;
  }
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(rows)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

/** The raw (still encoded) bytes of every image in a PDF. */
async function imageStreams(bytes: Uint8Array): Promise<string[]> {
  const document = await PDFDocument.load(bytes);
  return document.context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter(
      (object): object is PDFRawStream =>
        object instanceof PDFRawStream &&
        object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
    )
    .map((stream) => Buffer.from(stream.contents).toString('base64'));
}

function box(x0: number, y0: number, x1: number, y1: number) {
  return { x0, y0, x1, y1 };
}

/** One line of words on a level baseline, as the recogniser would report it. */
function line(
  words: [string, number, number][],
  top: number,
  bottom: number,
  base: number,
): OcrLine {
  const boxes = words.map(([, x0, x1]) => box(x0, top, x1, bottom));
  return {
    box: box(Math.min(...boxes.map((b) => b.x0)), top, Math.max(...boxes.map((b) => b.x1)), bottom),
    baseline: box(boxes[0]?.x0 ?? 0, base, boxes[boxes.length - 1]?.x1 ?? 1, base),
    words: words.map(([text], index) => ({ text, box: boxes[index] ?? box(0, 0, 1, 1) })),
  };
}

const LETTER: PageView = { box: { x: 0, y: 0, width: 612, height: 792 }, rotation: 0, scale: 2 };

function close(word: InvisibleWord | undefined, expected: Partial<InvisibleWord>) {
  expect(word).toBeDefined();
  for (const [key, value] of Object.entries(expected)) {
    if (typeof value === 'number') expect(word?.[key as keyof InvisibleWord]).toBeCloseTo(value, 6);
    else expect(word?.[key as keyof InvisibleWord]).toBe(value);
  }
}

describe('renderPlan', () => {
  it('draws ordinary pages at 300 DPI', () => {
    expect(renderPlan(612, 792, 1)).toEqual({
      scale: 300 / 72,
      dpi: 300,
      width: 2550,
      height: 3300,
    });
    expect(renderPlan(595.28, 841.89, 1)).toMatchObject({
      dpi: TARGET_DPI,
      width: 2480,
      height: 3507,
    });
  });

  it('lowers the resolution to keep within an iPhone canvas', () => {
    const a3 = renderPlan(841.89, 1190.55, 1);
    expect(a3.dpi).toBeCloseTo(287.67, 2);
    expect(a3.width * a3.height).toBeLessThanOrEqual(16_000_000);
    // A till receipt three inches wide and a hundred long is held back by its long side.
    const receipt = renderPlan(216, 7200, 1);
    expect(receipt.height).toBeLessThanOrEqual(16_384);
    expect(receipt.dpi).toBeCloseTo((72 * 16_384) / 7200, 6);
  });

  it('refuses a page too large to read, and one with no size', () => {
    expect(() => renderPlan(14_400, 14_400, 3)).toThrow(
      'Page 3 is too large to read: 508 × 508 cm.',
    );
    expect(() => renderPlan(Number.NaN, 792, 2)).toThrow(
      'Page 2 has no usable size, so it cannot be drawn.',
    );
    expect(() => renderPlan(0, 792, 2)).toThrow(ToolError);
    expect(() => renderPlan(-612, 792, 2)).toThrow(ToolError);
  });

  it('keeps a tiny page at least one pixel', () => {
    expect(renderPlan(0.1, 0.1, 1)).toMatchObject({ width: 1, height: 1 });
  });
});

describe('page counts and existing text', () => {
  it('refuses more pages than one run reads', () => {
    expect(() => checkPageCount(MAX_PAGES)).not.toThrow();
    expect(() => checkPageCount(MAX_PAGES + 1)).toThrow(
      'This PDF has 201 pages. This tool reads up to 200 pages at a time.',
    );
  });

  it('counts letters and digits in any script, not spaces or punctuation', () => {
    expect(textLayerCharacters([])).toBe(0);
    expect(textLayerCharacters(['  ', '— . ,', '\n'])).toBe(0);
    expect(textLayerCharacters(['Page 12'])).toBe(6);
    expect(textLayerCharacters(['Привет', 'שלום', '東京', 'é'])).toBe(13);
    expect(hasTextLayer(19)).toBe(false);
    expect(hasTextLayer(20)).toBe(true);
  });

  it('leaves pages with text alone by default, and reads them when asked', () => {
    expect(choosePages([0, 120, 3, 20], 'skip')).toEqual({ read: [0, 2], kept: [1, 3] });
    expect(choosePages([0, 120, 3, 20], 'include')).toEqual({ read: [0, 1, 2, 3], kept: [] });
  });

  it('says so when every page already has text', () => {
    expect(() => choosePages([40, 500], 'skip')).toThrow(
      'Every page of this PDF already has text, so there is nothing to recognise.',
    );
  });

  it('finds the text layer of a real PDF with the site’s own extraction', async () => {
    const document = await PDFDocument.create();
    const font = await document.embedFont(StandardFonts.Helvetica);
    document
      .addPage([612, 792])
      .drawText('Quarterly report for the board', { x: 72, y: 700, font, size: 14 });
    document.addPage([612, 792]).drawImage(await document.embedPng(grayPng(8, 8)), {
      x: 0,
      y: 0,
      width: 612,
      height: 792,
    });
    const text = await extractPdfText(await document.save());
    const counts = text.pages.map((page) => textLayerCharacters(page.runs.map((run) => run.text)));
    expect(counts).toEqual([26, 0]);
    expect(choosePages(counts, 'skip')).toEqual({ read: [1], kept: [0] });
  });
});

describe('readRecognition', () => {
  const image = { width: 1000, height: 800 };

  it('reads lines, words and baselines in order', () => {
    const lines = readRecognition(
      {
        blocks: [
          {
            paragraphs: [
              {
                lines: [
                  {
                    bbox: box(10, 10, 200, 40),
                    baseline: box(10, 34, 200, 34),
                    words: [
                      { text: 'Hello', bbox: box(10, 10, 90, 40) },
                      { text: 'world', bbox: box(100, 12, 200, 40) },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      image,
    );
    expect(lines).toEqual([
      {
        box: box(10, 10, 200, 40),
        baseline: box(10, 34, 200, 34),
        words: [
          { text: 'Hello', box: box(10, 10, 90, 40) },
          { text: 'world', box: box(100, 12, 200, 40) },
        ],
      },
    ]);
  });

  it('survives whatever the recogniser hands back', () => {
    for (const data of [null, undefined, 42, 'text', [], { blocks: null }, { blocks: 'no' }]) {
      expect(readRecognition(data, image)).toEqual([]);
    }
    const lines = readRecognition(
      {
        blocks: [
          null,
          { paragraphs: [{ lines: [null, { words: 'nope' }] }] },
          {
            paragraphs: [
              {
                lines: [
                  {
                    bbox: { x0: Number.NaN, y0: 0, x1: 1, y1: 1 },
                    baseline: { x0: 5, y0: 5, x1: 5, y1: 9 },
                    words: [
                      { text: '', bbox: box(0, 0, 10, 10) },
                      { text: ' \u0000\t', bbox: box(0, 0, 10, 10) },
                      { text: 42, bbox: box(0, 0, 10, 10) },
                      { text: 'nan', bbox: { x0: Number.NaN, y0: 0, x1: 10, y1: 10 } },
                      { text: 'inverted', bbox: box(50, 50, 10, 10) },
                      { text: 'flat', bbox: box(10, 10, 10, 30) },
                      { text: 'outside', bbox: box(1200, 900, 1300, 950) },
                      { text: 'stringly', bbox: { x0: '1', y0: 1, x1: 5, y1: 5 } },
                      { text: 'edge', bbox: box(-20, -5, 40, 30) },
                      { text: 'be\u0007ll\u200F', bbox: box(980, 790, 1100, 900) },
                      { text: 'שלום', bbox: box(300, 300, 360, 330) },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      image,
    );
    expect(lines).toHaveLength(1);
    const [only] = lines;
    // The line's own box was unusable: the words' boxes stand in. The vertical baseline is dropped.
    expect(only?.box).toEqual(box(0, 0, 1000, 800));
    expect(only?.baseline).toBeNull();
    expect(only?.words).toEqual([
      { text: 'edge', box: box(0, 0, 40, 30) },
      { text: 'be ll', box: box(980, 790, 1000, 800) },
      { text: 'שלום', box: box(300, 300, 360, 330) },
    ]);
  });

  it('stops at a sane number of words per page', () => {
    const words = Array.from({ length: MAX_WORDS_PER_PAGE + 50 }, () => ({
      text: 'x',
      bbox: box(1, 1, 2, 2),
    }));
    const lines = readRecognition(
      { blocks: [{ paragraphs: [{ lines: [{ bbox: box(0, 0, 9, 9), words }] }] }] },
      image,
    );
    expect(lines[0]?.words).toHaveLength(MAX_WORDS_PER_PAGE);
  });

  it('clips boxes to the image and rejects ones wholly outside', () => {
    expect(readBox(box(-10, -10, 2000, 2000), image)).toEqual(box(0, 0, 1000, 800));
    expect(readBox(box(1000, 0, 1100, 50), image)).toBeNull();
    expect(readBox(box(0, -50, 10, 0), image)).toBeNull();
    expect(readBox({ x0: 1, y0: 2, x1: Infinity, y1: 3 }, image)).toBeNull();
    expect(readBox(undefined, image)).toBeNull();
  });
});

describe('placeWords', () => {
  // At 144 DPI (2 pixels a point), a word whose box runs from (100, 200) to (300, 240)
  // pixels, on a baseline at 232, starts 50 points from the left of the displayed page
  // and 116 points from its top, and is 100 points wide and 20 tall.
  const hello = [line([['Hello', 100, 300]], 200, 240, 232)];

  it('maps an upright page', () => {
    const [word] = placeWords(hello, LETTER);
    close(word, { text: 'Hello', x: 50, y: 676, angle: 0, width: 100, height: 20 });
  });

  it('maps a page turned a quarter clockwise', () => {
    // Shown turned, the page's left edge is at the top and its bottom edge at the left:
    // 116 points from the top is x = 116, 50 points from the left is y = 50, and the
    // word runs up the page.
    const [word] = placeWords(hello, { ...LETTER, rotation: 90 });
    close(word, { x: 116, y: 50, angle: 90, width: 100, height: 20 });
  });

  it('maps a page turned upside down', () => {
    const [word] = placeWords(hello, { ...LETTER, rotation: 180 });
    close(word, { x: 562, y: 116, angle: 180 });
  });

  it('maps a page turned three quarters', () => {
    // The page's right edge is at the top and its top edge at the left.
    const [word] = placeWords(hello, { ...LETTER, rotation: 270 });
    close(word, { x: 612 - 116, y: 792 - 50, angle: 270 });
  });

  it('measures from the visible area of a page with a crop box', () => {
    const view: PageView = {
      box: { x: 36, y: 50, width: 540, height: 700 },
      rotation: 0,
      scale: 1,
    };
    const [word] = placeWords([line([['Cropped', 10, 60]], 20, 40, 36)], view);
    close(word, { x: 46, y: 50 + 700 - 36, width: 50, height: 20 });

    const [turned] = placeWords([line([['Cropped', 10, 60]], 20, 40, 36)], {
      ...view,
      rotation: 90,
    });
    // Displayed 700 wide and 540 tall: 36 from the top is x = 36 + 36, 10 from the left is y = 50 + 10.
    close(turned, { x: 72, y: 60, angle: 90 });
  });

  it('carries the space to the next word, but not across a column gap', () => {
    const words = placeWords(
      [
        line(
          [
            ['Total', 100, 200],
            ['due', 220, 280],
            ['385.00', 900, 1040],
          ],
          200,
          240,
          232,
        ),
      ],
      LETTER,
    );
    expect(words.map((word) => word.text)).toEqual(['Total ', 'due', '385.00']);
    close(words[0], { width: 60 });
    close(words[1], { width: 30 });
    close(words[2], { x: 450, width: 70 });
  });

  it('runs words along a sloping baseline', () => {
    // A baseline rising 10 pixels over 100: the words turn 5.71 degrees counterclockwise.
    const sloped: OcrLine = {
      box: box(0, 90, 100, 140),
      baseline: box(0, 130, 100, 120),
      words: [
        { text: 'up', box: box(0, 95, 40, 140) },
        { text: 'hill', box: box(50, 90, 100, 135) },
      ],
    };
    const view: PageView = { box: { x: 0, y: 0, width: 200, height: 200 }, rotation: 0, scale: 1 };
    const [first, second] = placeWords([sloped], view);
    const angle = (Math.atan(0.1) * 180) / Math.PI;
    close(first, { x: 0, y: 70, angle, width: 50 / Math.cos(Math.atan(0.1)) });
    close(second, { x: 50, y: 75, angle });
    // The box's 50 pixels include the 10 the line rises across it.
    close(first, { height: 40 * Math.cos(Math.atan(0.1)) });
  });

  it('distrusts a baseline that is too steep, or missing', () => {
    const steep: OcrLine = { ...line([['Odd', 0, 50]], 0, 50, 40), baseline: box(0, 0, 10, 50) };
    const missing: OcrLine = { ...line([['None', 0, 50]], 0, 50, 40), baseline: null };
    const view: PageView = { box: { x: 0, y: 0, width: 100, height: 100 }, rotation: 0, scale: 1 };
    for (const candidate of [steep, missing]) {
      const [word] = placeWords([candidate], view);
      // Level, with the baseline 22% of the line's height above its bottom.
      close(word, { angle: 0, y: 100 - (50 - 0.22 * 50), height: 50 });
    }
  });

  it('writes nothing for a view without a scale', () => {
    expect(placeWords(hello, { ...LETTER, scale: 0 })).toEqual([]);
    expect(placeWords(hello, { ...LETTER, scale: Number.NaN })).toEqual([]);
    expect(placeWords([], LETTER)).toEqual([]);
  });
});

describe('a searchable file, read back', () => {
  /**
   * Builds a scanned page, pretends the recogniser read words at known pixel
   * places on the page as pdf.js would draw it, writes them, and reads the
   * result with the site's own text extraction.
   */
  async function roundTrip(
    setup: (page: ReturnType<PDFDocument['getPage']>) => void,
    view: PageView,
    lines: OcrLine[],
  ) {
    const scan = await scanPdfFromImage(grayPng(40, 50), 612, 792);
    const source = await PDFDocument.load(scan);
    setup(source.getPage(0));
    const original = await source.save();

    const document = await openPdf(original);
    const report = await writeInvisibleText(document, 0, placeWords(lines, view));
    const output = await savePdf(document);
    const text = await extractPdfText(output.slice());
    const runs = (text.pages[0]?.runs ?? []).filter((run) => run.text.trim() !== '');
    return { original, output, report, runs };
  }

  const words = [
    line(
      [
        ['Invoice', 200, 480],
        ['20417', 520, 720],
      ],
      300,
      360,
      350,
    ),
    line([['Paid', 200, 340]], 500, 560, 550),
  ];

  it('holds the recognised words where they are printed, and keeps the page image', async () => {
    const { original, output, report, runs } = await roundTrip(() => undefined, LETTER, words);
    expect(report).toEqual({ written: 3, leftOut: 0, characters: [] });
    // Words on one line read back as one phrase, so a search for both finds them.
    expect(runs.map((run) => run.text.trim())).toEqual(['Invoice 20417', 'Paid']);
    const [invoice, paid] = runs;
    expect(invoice?.x).toBeCloseTo(100, 3);
    expect(invoice?.y).toBeCloseTo(792 - 175, 3);
    // From the left of "Invoice" (200 px) to the right of "20417" (720 px), at 2 px a point.
    expect(invoice?.width).toBeCloseTo(260, 1);
    expect(paid?.x).toBeCloseTo(100, 3);
    expect(paid?.y).toBeCloseTo(792 - 275, 3);
    expect(paid?.width).toBeCloseTo(70, 1);

    // The page picture is the very same bytes, and the page the same size.
    expect(await imageStreams(output)).toEqual(await imageStreams(original));
    const saved = await PDFDocument.load(output);
    expect(saved.getPage(0).getSize()).toEqual({ width: 612, height: 792 });
  });

  it('keeps a turned, cropped page as it was and its words in place', async () => {
    const view: PageView = {
      box: { x: 36, y: 36, width: 540, height: 720 },
      rotation: 90,
      scale: 2,
    };
    const { output, runs } = await roundTrip(
      (page) => {
        page.setRotation(degrees(90));
        page.setCropBox(36, 36, 540, 720);
      },
      view,
      [line([['Sideways', 100, 300]], 200, 240, 232)],
    );
    expect(runs.map((run) => run.text)).toEqual(['Sideways']);
    // Shown turned, 116 points from the top of the visible area is x = 36 + 116 and
    // 50 from its left is y = 36 + 50, running up the page.
    expect(runs[0]?.x).toBeCloseTo(152, 3);
    expect(runs[0]?.y).toBeCloseTo(86, 3);
    expect(runs[0]?.horizontal).toBe(false);
    const page = (await PDFDocument.load(output)).getPage(0);
    expect(page.getRotation().angle).toBe(90);
    expect(page.getCropBox()).toEqual({ x: 36, y: 36, width: 540, height: 720 });
  });

  it('leaves out right-to-left and other text the standard font cannot hold', async () => {
    const { report, runs } = await roundTrip(() => undefined, LETTER, [
      line(
        [
          ['שלום', 600, 700],
          ['Café', 200, 300],
          ['ﬁnal', 320, 420],
          ['Привет', 440, 560],
        ],
        300,
        360,
        350,
      ),
    ]);
    expect(report).toEqual({
      written: 2,
      leftOut: 2,
      characters: ['ש', 'ל', 'ו', 'ם', 'П', 'р', 'и', 'в', 'е', 'т'],
    });
    expect(runs.map((run) => run.text.trim())).toEqual(['Café final']);
  });
});

describe('the result', () => {
  const summary: RunSummary = {
    pageCount: 6,
    kept: [1, 2, 3],
    read: [
      { page: 4, words: 310 },
      { page: 5, words: 0 },
      { page: 6, words: 1 },
    ],
    leftOut: 2,
    characters: ['ő', 'ā'],
  };

  it('says what was read, left alone and left out', () => {
    const readout = resultReadout(summary);
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: 'Made 2 pages searchable with 311 recognised words.',
    });
    expect(readout.sections[0]).toEqual({
      kind: 'stats',
      stats: [
        { label: 'Words added', value: '311' },
        { label: 'Pages read', value: '3' },
        { label: 'Pages left as they were', value: '3' },
      ],
    });
    const notes = readout.sections.flatMap((section) =>
      section.kind === 'note' ? [section.text] : [],
    );
    expect(notes).toContain('Pages 1–3 already had text and were left as they were.');
    expect(notes).toContain('No words were found on page 5, so it is unchanged.');
    expect(notes).toContain(
      '2 words with characters the standard PDF font cannot hold (ő ā) were left out of the text layer rather than written wrongly.',
    );
  });

  it('refuses a run that found no words at all', () => {
    expect(() =>
      checkFoundWords({ ...summary, read: [{ page: 4, words: 0 }], leftOut: 0, characters: [] }),
    ).toThrow('No words were found on the scanned pages.');
    expect(() => checkFoundWords(summary)).not.toThrow();
  });

  it('says that words were found but could not be written, when that is why none were added', () => {
    const run = () =>
      checkFoundWords({
        ...summary,
        read: [{ page: 4, words: 0 }],
        leftOut: 7,
        characters: ['Ж', 'ð'],
      });
    expect(run).toThrow(ToolError);
    expect(run).toThrow(
      '7 words were recognised, but none could be written with the standard PDF font (Ж ð), so no searchable file was made.',
    );
    expect(run).not.toThrow(/No words were found/);
    expect(() =>
      checkFoundWords({
        ...summary,
        read: [{ page: 4, words: 0 }],
        leftOut: 1,
        characters: ['Ж'],
      }),
    ).toThrow(
      '1 word was recognised, but it could not be written with the standard PDF font (Ж), so no searchable file was made.',
    );
  });

  it('lists pages as short ranges', () => {
    expect(pageList([])).toBe('');
    expect(pageList([7])).toBe('7');
    expect(pageList([5, 1, 2, 3, 9, 10, 2])).toBe('1–3, 5, 9–10');
  });

  it('names the file and counts progress across pages', () => {
    expect(outputName('Scan 2026.PDF')).toBe('Scan 2026-searchable.pdf');
    expect(overallProgress(0, 4, 0.5)).toBe(0.125);
    expect(overallProgress(3, 4, 2)).toBe(1);
    expect(overallProgress(1, 4, Number.NaN)).toBe(0.25);
    expect(overallProgress(0, 0, 0.5)).toBe(0);
  });

  it('relates the drawn image to the page', () => {
    expect(pageView([0, 0, 612, 792], 0, 2550)).toEqual({
      box: { x: 0, y: 0, width: 612, height: 792 },
      rotation: 0,
      scale: 2550 / 612,
    });
    // Turned, the drawn width is the page's height.
    expect(pageView([36, 36, 576, 756], -270, 1440)).toEqual({
      box: { x: 36, y: 36, width: 540, height: 720 },
      rotation: 90,
      scale: 2,
    });
  });

  it('reads pdf.js page views either way round', () => {
    expect(viewBox([36, 36, 576, 756])).toEqual({ x: 36, y: 36, width: 540, height: 720 });
    expect(viewBox([576, 756, 36, 36])).toEqual({ x: 36, y: 36, width: 540, height: 720 });
  });
});

describe('placement, checked against pdf.js’s own view of the page', () => {
  /**
   * The recogniser sees the page as pdf.js draws it. A word read at a pixel box
   * must come back, through the saved file and pdf.js's viewport, at that same
   * pixel box, whatever the page's rotation, crop box and size.
   */
  it.each([0, 90, 180, 270])(
    'puts words where they are printed on a cropped page turned %i degrees',
    async (rotation) => {
      const scan = await PDFDocument.create();
      scan.addPage([612, 792]);
      const page = scan.addPage([842, 595]);
      page.setCropBox(50, 30, 700, 500);
      page.setRotation(degrees(rotation));
      const original = await scan.save();

      // eslint-disable-next-line no-restricted-syntax -- Node cannot start the vendor loader's browser worker.
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const before = await pdfjs.getDocument({ data: original.slice(), useSystemFonts: false })
        .promise;
      const shown = await before.getPage(2);
      const base = shown.getViewport({ scale: 1 });
      const plan = renderPlan(base.width, base.height, 2);
      const viewport = shown.getViewport({ scale: plan.scale });
      const view = pageView(shown.view, shown.rotate, viewport.width);
      await before.loadingTask.destroy();

      const lines = [
        line(
          [
            ['Ledger', 400, 900],
            ['2024', 960, 1200],
          ],
          300,
          380,
          360,
        ),
        line([['Total', 400, 700]], 600, 680, 660),
      ];
      const document = await openPdf(original);
      const report = await writeInvisibleText(document, 1, placeWords(lines, view));
      expect(report.written).toBe(3);
      const output = await savePdf(document);

      const after = await pdfjs.getDocument({ data: output.slice(), useSystemFonts: false })
        .promise;
      try {
        expect((await (await after.getPage(1)).getTextContent()).items).toHaveLength(0);
        const read = await after.getPage(2);
        const port = read.getViewport({ scale: plan.scale });
        const items = (await read.getTextContent()).items.filter(
          (item): item is Extract<typeof item, { str: string }> =>
            'str' in item && item.str.trim() !== '',
        );
        const found = (start: string) => {
          const item = items.find((candidate) => candidate.str.startsWith(start));
          expect(item).toBeDefined();
          const [a = 0, b = 0, , , e = 0, f = 0] = item?.transform ?? [];
          const [x, y] = port.convertToViewportPoint(e, f) as [number, number];
          const [x2, y2] = port.convertToViewportPoint(e + a, f + b) as [number, number];
          return { x, y, dx: x2 - x, dy: y2 - y, width: (item?.width ?? 0) * plan.scale };
        };
        const ledger = found('Ledger');
        expect(ledger.x).toBeCloseTo(400, 3);
        expect(ledger.y).toBeCloseTo(360, 3);
        // Upright as shown: running right, not up, down or backwards.
        expect(ledger.dx).toBeGreaterThan(0);
        expect(Math.abs(ledger.dy)).toBeLessThan(1e-6);
        const total = found('Total');
        expect(total.x).toBeCloseTo(400, 3);
        expect(total.y).toBeCloseTo(660, 3);
        expect(total.width).toBeCloseTo(300, 1);
        expect(items.map((item) => item.str).join('|')).toMatch(/^Ledger ?\|?2024\|?Total$/);
      } finally {
        await after.loadingTask.destroy();
      }
    },
  );
});

describe('signed files', () => {
  type Context = PDFDocument['context'];
  /** A one-page PDF whose form holds the fields `build` makes, read back as a file. */
  async function withForm(
    build: (context: Context) => unknown[],
    extra: Record<string, unknown> = {},
  ) {
    const document = await PDFDocument.create();
    document.addPage([200, 200]);
    const { context } = document;
    document.catalog.set(
      PDFName.of('AcroForm'),
      context.obj({ Fields: build(context), ...extra } as Parameters<Context['obj']>[0]),
    );
    return openPdf(await document.save());
  }
  const signature = (context: Context) =>
    context.register(context.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', Contents: 'x' }));

  it('does not call an empty signature field a signature, whatever SigFlags says', async () => {
    const form = await withForm(
      (context) => [context.register(context.obj({ FT: 'Sig', T: 'Sign here' }))],
      { SigFlags: 1 },
    );
    expect(await hasSignatures(form)).toBe(false);
    expect(await hasSignatures(await withForm(() => [], { SigFlags: 3 }))).toBe(false);
  });

  it('finds a signed field, with or without SigFlags, nested in Kids, its type inherited', async () => {
    expect(
      await hasSignatures(
        await withForm((context) => [
          context.register(context.obj({ FT: 'Sig', T: 'Approved', V: signature(context) })),
        ]),
      ),
    ).toBe(true);
    expect(
      await hasSignatures(
        await withForm((context) => {
          const leaf = context.register(context.obj({ T: 'b', V: signature(context) }));
          const middle = context.register(context.obj({ T: 'a', Kids: [leaf] }));
          return [
            context.register(context.obj({ FT: 'Tx', T: 'name' })),
            context.register(context.obj({ FT: 'Sig', T: 'top', Kids: [middle] })),
          ];
        }),
      ),
    ).toBe(true);
    // A text field's value is not a signature, even with a signature's shape.
    expect(
      await hasSignatures(
        await withForm((context) => [
          context.register(context.obj({ FT: 'Tx', T: 'note', V: signature(context) })),
        ]),
      ),
    ).toBe(false);
  });

  it('survives a field tree with a cycle, one too deep or too large, and a damaged form', async () => {
    const cycle = await withForm((context) => {
      const field = context.obj({ FT: 'Sig', T: 'loop' });
      const ref = context.register(field);
      field.set(PDFName.of('Kids'), context.obj([ref]));
      return [ref, ref];
    });
    expect(await hasSignatures(cycle)).toBe(false);

    const deep = await withForm((context) => {
      let ref = context.register(context.obj({ V: signature(context) }));
      for (let level = 0; level < 500; level += 1) {
        ref = context.register(context.obj({ Kids: [ref] }));
      }
      return [context.register(context.obj({ FT: 'Sig', Kids: [ref] }))];
    });
    expect(await hasSignatures(deep)).toBe(false);

    const wide = await withForm((context) => {
      const fields = Array.from({ length: 30_000 }, () =>
        context.register(context.obj({ FT: 'Tx' })),
      );
      // Past the bound, the walk stops: this one is never reached.
      return [context.register(context.obj({ FT: 'Sig', V: signature(context) })), ...fields];
    });
    const started = Date.now();
    expect(await hasSignatures(wide)).toBe(false);
    expect(Date.now() - started).toBeLessThan(2_000);

    const document = await PDFDocument.create();
    document.addPage([200, 200]);
    document.catalog.set(PDFName.of('AcroForm'), document.context.obj([1, 2]));
    expect(await hasSignatures(await openPdf(await document.save()))).toBe(false);
  });

  it('warns that the signature will no longer verify', () => {
    const summary: RunSummary = {
      pageCount: 1,
      kept: [],
      read: [{ page: 1, words: 12 }],
      leftOut: 0,
      characters: [],
      signed: true,
    };
    const warnings = resultReadout(summary).sections.flatMap((section) =>
      section.kind === 'note' && section.tone === 'warn' ? [section.text] : [],
    );
    expect(warnings).toEqual([
      'This PDF is digitally signed. Adding the text layer writes the file out again, so its signature will no longer verify: keep the original wherever the signature matters.',
    ]);
    expect(
      resultReadout({ ...summary, signed: false }).sections.some(
        (section) => section.kind === 'note' && section.tone === 'warn',
      ),
    ).toBe(false);
  });
});
