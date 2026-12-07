import { crc32, deflateSync } from 'node:zlib';
import {
  PDFContentStream,
  PDFDocument,
  PDFRawStream,
  StandardFonts,
  decodePDFRawStream,
  degrees,
  type PDFPage,
} from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  ANCHORS,
  MAX_TILES,
  cleanStampText,
  expandTokens,
  formatCalendarDate,
  isStandardText,
  localCalendarDate,
  mmToPoints,
  nonStandardCharacters,
  parseCalendarDate,
  parseHexColor,
  placeAt,
  rasterizeWithCanvas,
  splitRuns,
  stampPages,
  tileCenters,
  toPageSpace,
  viewSize,
  type RasterRun,
  type Stamp,
} from './index';

const pdfjs = vi.hoisted(() => ({ openPdf: vi.fn() }));
vi.mock('@/lib/vendor/pdfjs', () => pdfjs);

/** A real one-pixel PNG, built here so the test needs no binary fixture. */
function tinyPng(): Uint8Array {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(Buffer.from([0, 0, 0, 0, 255]))),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

const fakeRaster = vi.fn(async (text: string, style: { fontSize: number }): Promise<RasterRun> => ({
  png: tinyPng(),
  width: Array.from(text).length * style.fontSize * 0.5,
  ascent: style.fontSize * 0.9,
  descent: style.fontSize * 0.3,
}));

/** The page's whole content, decoded, in drawing order. */
function contentOf(document: PDFDocument, page: PDFPage): string {
  const contents = page.node.normalizedEntries().Contents;
  if (!contents) return '';
  const parts: string[] = [];
  for (let i = 0; i < contents.size(); i += 1) {
    const stream = document.context.lookup(contents.get(i));
    if (stream instanceof PDFContentStream) parts.push(stream.getContentsString());
    else if (stream instanceof PDFRawStream) {
      parts.push(Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1'));
    }
  }
  return parts.join('\n');
}

const hex = (text: string) => `<${Buffer.from(text, 'latin1').toString('hex').toUpperCase()}>`;

/** Every text matrix in a content stream: [a, b, c, d, e, f]. */
function textMatrices(content: string): number[][] {
  return [
    ...content.matchAll(/([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) Tm/g),
  ].map((match) => match.slice(1).map(Number));
}

async function makeDocument(sizes: [number, number][], rotations: number[] = []) {
  const document = await PDFDocument.create();
  sizes.forEach((size, index) => {
    const page = document.addPage(size);
    page.drawRectangle({ x: 0, y: 0, width: 10, height: 10 });
    if (rotations[index]) page.setRotation(degrees(rotations[index] ?? 0));
  });
  return PDFDocument.load(await document.save());
}

const base: Stamp = {
  text: 'Page',
  anchor: 'bottom-center',
  margin: 20,
  fontSize: 10,
  color: '#000000',
};

describe('isStandardText', () => {
  it('accepts Western European text and refuses other scripts', () => {
    expect(isStandardText('Café “quoted” – 100 € ™ œ Ÿ')).toBe(true);
    expect(isStandardText('')).toBe(true);
    expect(isStandardText('Zażółć')).toBe(false);
    expect(isStandardText('Страница')).toBe(false);
    expect(isStandardText('页')).toBe(false);
    expect(isStandardText('😀')).toBe(false);
    expect(isStandardText('́')).toBe(false);
  });

  it('agrees with what pdf-lib’s Helvetica can encode, code point by code point', async () => {
    const document = await PDFDocument.create();
    const font = await document.embedFont(StandardFonts.Helvetica);
    for (let code = 0x20; code < 0x2200; code += 1) {
      if (code >= 0xd800 && code <= 0xdfff) continue;
      const char = String.fromCodePoint(code);
      let encodable = true;
      try {
        font.encodeText(char);
      } catch {
        encodable = false;
      }
      expect([code, isStandardText(char)]).toEqual([code, encodable]);
    }
  });
});

describe('cleanStampText', () => {
  it('composes accents, flattens line breaks and trims', () => {
    expect(cleanStampText('  Café\nline\ttwo\u2028end  ')).toBe('Café line two end');
    expect(cleanStampText('\n\t ')).toBe('');
  });

  it('strips zero-width format characters while preserving emoji and script joiners', () => {
    expect(cleanStampText('Page\u200B \u200C1\u2060\uFEFF\u00AD')).toBe('Page 1');
    expect(cleanStampText('\u200B\u200C\u200D\u2060\uFEFF\u00AD')).toBe('');
    expect(cleanStampText('foo\u200Cbar\u200C')).toBe('foobar');
    expect(cleanStampText('foo\u200Dbar\u200D')).toBe('foobar');
    expect(cleanStampText('\u200D👩‍💻 ❤️‍🔥\u200D')).toBe('👩‍💻 ❤️‍🔥');
    expect(cleanStampText('می\u200Cروم کتاب\u200Cها')).toBe('می\u200Cروم کتاب\u200Cها');
    expect(cleanStampText('\u200Cمی\u200Cروم\u200C')).toBe('می\u200Cروم');
    expect(cleanStampText('ക\u0D4D\u200D')).toBe('ക\u0D4D\u200D');
    expect(cleanStampText('र\u094D\u200Dय')).toBe('र\u094D\u200Dय');
  });
});

describe('splitRuns', () => {
  it('keeps standard text and other scripts apart, spaces with the run before', () => {
    expect(splitRuns('Page 3 – Страница 3')).toEqual([
      { text: 'Page 3 – ', standard: true },
      { text: 'Страница ', standard: false },
      { text: '3', standard: true },
    ]);
  });

  it('keeps a whole emoji sequence and leading spaces in one run', () => {
    expect(splitRuns(' 👩‍💻 ok')).toEqual([
      { text: ' 👩‍💻 ', standard: false },
      { text: 'ok', standard: true },
    ]);
    expect(splitRuns('')).toEqual([]);
    expect(splitRuns('   ')).toEqual([{ text: '   ', standard: true }]);
  });

  it('keeps mixed right-to-left text with digits and Latin in one non-standard run', () => {
    expect(splitRuns('صفحة 3 من 10')).toEqual([{ text: 'صفحة 3 من 10', standard: false }]);
    expect(splitRuns('Page 1 — שלום 2026')).toEqual([
      { text: 'Page 1 — שלום 2026', standard: false },
    ]);
  });

  it('rebuilds the text exactly', () => {
    const text = 'Αθήνα 2026 — 東京 · Zürich 🇺🇦 end';
    expect(
      splitRuns(text)
        .map((run) => run.text)
        .join(''),
    ).toBe(text);
  });

  it('lists the characters a standard font cannot draw, once each', () => {
    expect(nonStandardCharacters('żółw żaba ok')).toEqual(['ż', 'ł']);
  });
});

describe('expandTokens', () => {
  const values = { page: '3', pages: '12', name: 'Report' };

  it('fills placeholders, ignoring case and spaces inside the braces', () => {
    expect(expandTokens('Page {page} of {PAGES} · { name }', values)).toBe('Page 3 of 12 · Report');
    expect(expandTokens('', values)).toBe('');
    expect(expandTokens('no tokens', values)).toBe('no tokens');
  });

  it('writes literal braces for doubled ones and leaves a lone brace alone', () => {
    expect(expandTokens('{{page}} is {page}; a { lone', values)).toBe('{page} is 3; a { lone');
  });

  it('refuses an unknown placeholder, naming it and listing the known ones', () => {
    const attempt = () => expandTokens('Page {pgae}', values);
    expect(attempt).toThrow(ToolError);
    expect(attempt).toThrow('“{pgae}” is not a placeholder this tool knows.');
    try {
      attempt();
    } catch (error) {
      expect((error as ToolError).detail).toBe(
        'Use one of {page}, {pages}, {name}. Write {{ or }} for a literal brace.',
      );
    }
    expect(() => expandTokens('{__proto__}', values)).toThrow('“{__proto__}”');
    expect(() => expandTokens('{}', values)).toThrow('“{}”');
  });
});

describe('dates', () => {
  it('reads year-month-day with dashes, slashes, dots and full-width digits', () => {
    expect(parseCalendarDate('2026-12-05')).toEqual({ year: 2026, month: 12, day: 5 });
    expect(parseCalendarDate(' 2026/3/1 ')).toEqual({ year: 2026, month: 3, day: 1 });
    expect(parseCalendarDate('２０２４．０２．２９')).toEqual({ year: 2024, month: 2, day: 29 });
    expect(parseCalendarDate('2026–01–31')).toEqual({ year: 2026, month: 1, day: 31 });
  });

  it('refuses empty, malformed and impossible dates', () => {
    expect(() => parseCalendarDate('  ')).toThrow('Enter a date.');
    expect(() => parseCalendarDate('5 Dec 2026')).toThrow('“5 Dec 2026” is not a date.');
    expect(() => parseCalendarDate('12/05/2026')).toThrow('is not a date');
    expect(() => parseCalendarDate('2026-02-29')).toThrow(
      '2026-02-29 does not exist in the calendar.',
    );
    expect(() => parseCalendarDate('2026-13-01')).toThrow('does not exist');
    expect(() => parseCalendarDate('0000-01-01')).toThrow('does not exist');
    expect(() => parseCalendarDate('1900-02-29')).toThrow('does not exist');
    expect(parseCalendarDate('2000-02-29').day).toBe(29);
  });

  it('writes every format', () => {
    const date = { year: 2026, month: 3, day: 7 };
    expect(formatCalendarDate(date, 'iso')).toBe('2026-03-07');
    expect(formatCalendarDate(date, 'dmy-slash')).toBe('07/03/2026');
    expect(formatCalendarDate(date, 'mdy-slash')).toBe('03/07/2026');
    expect(formatCalendarDate(date, 'dmy-dot')).toBe('07.03.2026');
    expect(formatCalendarDate(date, 'long')).toBe('7 March 2026');
    expect(formatCalendarDate(date, 'long-us')).toBe('March 7, 2026');
    expect(formatCalendarDate(date, 'short')).toBe('7 Mar 2026');
    expect(formatCalendarDate({ year: 999, month: 12, day: 31 }, 'iso')).toBe('0999-12-31');
  });

  it('takes the calendar date in local time', () => {
    expect(localCalendarDate(new Date(2026, 0, 1, 23, 59))).toEqual({
      year: 2026,
      month: 1,
      day: 1,
    });
  });
});

describe('geometry', () => {
  const view = { width: 600, height: 800 };
  const box = { width: 100, ascent: 8, descent: 2 };

  it('places a line at each of the nine spots, margin from the edges', () => {
    const at = Object.fromEntries(
      ANCHORS.map((anchor) => [anchor, placeAt(view, box, anchor, 20)]),
    );
    expect(at['bottom-left']).toEqual({ x: 20, y: 22, angle: 0 });
    expect(at['bottom-center']).toEqual({ x: 250, y: 22, angle: 0 });
    expect(at['bottom-right']).toEqual({ x: 480, y: 22, angle: 0 });
    expect(at['top-left']).toEqual({ x: 20, y: 772, angle: 0 });
    expect(at['center']).toEqual({ x: 250, y: 397, angle: 0 });
    expect(at['middle-right']).toEqual({ x: 480, y: 397, angle: 0 });
  });

  it('keeps a turned line inside the margin', () => {
    const at = placeAt(view, box, 'top-right', 10, 90);
    // Turned a quarter, the box is 10 wide and 100 tall; its baseline runs up the page.
    expect(at.x).toBeCloseTo(588);
    expect(at.y).toBeCloseTo(690);
    expect(at.angle).toBe(90);
  });

  it('maps the view onto rotated pages so the text reads upright', () => {
    const crop = { x: 0, y: 0, width: 600, height: 800 };
    expect(viewSize(crop, 90)).toEqual({ width: 800, height: 600 });
    // The view's bottom left is the page's bottom right on a page turned 90 clockwise.
    expect(toPageSpace({ x: 0, y: 0, angle: 0 }, crop, 90)).toEqual({ x: 600, y: 0, angle: 90 });
    expect(toPageSpace({ x: 0, y: 0, angle: 0 }, crop, 180)).toEqual({
      x: 600,
      y: 800,
      angle: 180,
    });
    expect(toPageSpace({ x: 0, y: 0, angle: 0 }, crop, 270)).toEqual({ x: 0, y: 800, angle: 270 });
    expect(toPageSpace({ x: 5, y: 7, angle: 45 }, { ...crop, x: 10, y: 20 }, 0)).toEqual({
      x: 15,
      y: 27,
      angle: 45,
    });
  });

  it('tiles copies that cover the view and all touch it', () => {
    const bounds = { width: 100, height: 20 };
    const centers = tileCenters(view, bounds, 50);
    expect(centers).toContainEqual({ x: 300, y: 400 });
    for (const c of centers) {
      expect(c.x + 50).toBeGreaterThanOrEqual(0);
      expect(c.x - 50).toBeLessThanOrEqual(600);
    }
    // Rows 70 points apart over 800 points of height.
    expect(new Set(centers.map((c) => c.y)).size).toBeGreaterThanOrEqual(11);
  });

  it('converts millimetres to points', () => {
    expect(mmToPoints(25.4)).toBeCloseTo(72);
    expect(mmToPoints(0)).toBe(0);
  });

  it('reads colours', () => {
    expect(parseHexColor('#FF8000')).toEqual({ r: 1, g: 128 / 255, b: 0 });
    expect(() => parseHexColor('red')).toThrow('“red” is not a color written as #rrggbb.');
  });
});

describe('stampPages', () => {
  it('writes selectable text on the chosen pages, after the existing content', async () => {
    const document = await makeDocument([
      [600, 800],
      [600, 800],
      [600, 800],
    ]);
    const progress: number[] = [];
    const report = await stampPages(
      document,
      [0, 2],
      (index) => [{ ...base, text: `Page ${index + 1} of 3` }],
      { onProgress: (done) => progress.push(done) },
    );
    expect(report).toEqual({ pages: 2, imageRuns: 0 });
    expect(progress).toEqual([1, 2]);
    const first = contentOf(document, document.getPage(0));
    expect(first).toContain(hex('Page 1 of 3'));
    // Existing content is wrapped in q … Q and the stamp comes after it.
    expect(first.trimStart().startsWith('q')).toBe(true);
    expect(first.indexOf('re')).toBeLessThan(first.indexOf(hex('Page 1 of 3')));
    expect(contentOf(document, document.getPage(1))).not.toContain('Tj');
    expect(contentOf(document, document.getPage(2))).toContain(hex('Page 3 of 3'));

    const reloaded = await PDFDocument.load(await document.save());
    expect(reloaded.getPageCount()).toBe(3);
  });

  it('centres the text on its baseline at the bottom margin', async () => {
    const document = await makeDocument([[600, 800]]);
    await stampPages(document, [0], () => [{ ...base, text: 'Hi' }]);
    const font = await document.embedFont(StandardFonts.Helvetica);
    const width = font.widthOfTextAtSize('Hi', 10);
    const descent = font.heightAtSize(10) - font.heightAtSize(10, { descender: false });
    const [matrix] = textMatrices(contentOf(document, document.getPage(0)));
    expect(matrix?.[4]).toBeCloseTo(300 - width / 2, 3);
    expect(matrix?.[5]).toBeCloseTo(20 + descent, 3);
  });

  it('draws upright on a page turned 90 degrees', async () => {
    const document = await makeDocument([[600, 800]], [90]);
    await stampPages(document, [0], () => [{ ...base, anchor: 'bottom-left', text: 'A' }]);
    const [matrix] = textMatrices(contentOf(document, document.getPage(0)));
    // Rotated a quarter turn: the baseline runs up the page, near its right edge.
    expect(matrix?.[0]).toBeCloseTo(0);
    expect(matrix?.[1]).toBeCloseTo(1);
    expect(matrix?.[4]).toBeGreaterThan(560);
    expect(matrix?.[5]).toBeCloseTo(20, 0);
  });

  it('draws other scripts as images, drawing each distinct run once', async () => {
    fakeRaster.mockClear();
    const document = await makeDocument([
      [600, 800],
      [600, 800],
    ]);
    const report = await stampPages(
      document,
      [0, 1],
      (index) => [{ ...base, text: `Страница ${index + 1}` }],
      { rasterize: fakeRaster },
    );
    expect(report.imageRuns).toBe(1);
    expect(fakeRaster).toHaveBeenCalledTimes(1);
    expect(fakeRaster).toHaveBeenCalledWith('Страница ', {
      fontSize: 10,
      bold: false,
      color: '#000000',
    });
    const content = contentOf(document, document.getPage(1));
    expect(content).toContain(hex('2'));
    expect(content).toMatch(/\/Image\S* Do/);
  });

  it('names the characters it cannot draw when there is no rasterizer', async () => {
    const document = await makeDocument([[600, 800]]);
    await expect(stampPages(document, [0], () => [{ ...base, text: 'żółw' }])).rejects.toThrow(
      'The standard PDF font cannot draw ż ł.',
    );
  });

  it('reports a rasterizer failure in words', async () => {
    const document = await makeDocument([[600, 800]]);
    const failing = vi.fn(async () => {
      throw new Error('canvas is gone');
    });
    await expect(
      stampPages(document, [0], () => [{ ...base, text: '日本' }], { rasterize: failing }),
    ).rejects.toThrow(ToolError);
  });

  it('tiles across the page and refuses a tile count that would flood it', async () => {
    const document = await makeDocument([[600, 800]]);
    await stampPages(document, [0], () => [
      { ...base, text: 'DRAFT', fontSize: 40, angle: 45, opacity: 0.3, tile: { gap: 60 } },
    ]);
    const content = contentOf(document, document.getPage(0));
    expect(content.split('Tj').length - 1).toBeGreaterThan(4);
    expect(content).toMatch(/\/GS\S* gs/);

    await expect(
      stampPages(document, [0], () => [{ ...base, text: '.', fontSize: 1, tile: { gap: 0 } }]),
    ).rejects.toThrow(/copies on one page, more than this tool draws/);
    expect(MAX_TILES).toBeGreaterThan(100);
  });

  it('skips empty text and refuses bad sizes and colours', async () => {
    const document = await makeDocument([[600, 800]]);
    const report = await stampPages(document, [0], () => [{ ...base, text: ' \n ' }]);
    expect(report.pages).toBe(0);
    const invisible = await stampPages(document, [0], () => [{ ...base, text: '\u200B\uFEFF' }]);
    expect(invisible.pages).toBe(0);
    fakeRaster.mockClear();
    const cleaned = await stampPages(
      document,
      [0],
      () => [{ ...base, text: 'Page\u200B 1\uFEFF' }],
      { rasterize: fakeRaster },
    );
    expect(cleaned).toEqual({ pages: 1, imageRuns: 0 });
    expect(fakeRaster).not.toHaveBeenCalled();
    expect(contentOf(document, document.getPage(0))).toContain(hex('Page 1'));
    await expect(stampPages(document, [0], () => [{ ...base, fontSize: 0 }])).rejects.toThrow(
      'The text size must be a positive number.',
    );
    await expect(stampPages(document, [0], () => [{ ...base, color: 'blue' }])).rejects.toThrow(
      '“blue” is not a color',
    );
  });

  it('stops when cancelled', async () => {
    const document = await makeDocument([[600, 800]]);
    const controller = new AbortController();
    controller.abort();
    await expect(
      stampPages(document, [0], () => [base], { signal: controller.signal }),
    ).rejects.toThrow();
  });

  it('handles a few hundred pages', async () => {
    const document = await makeDocument(
      Array.from({ length: 300 }, () => [200, 200] as [number, number]),
    );
    const indices = Array.from({ length: 300 }, (_, index) => index);
    const report = await stampPages(document, indices, (index) => [
      { ...base, text: String(index + 1) },
    ]);
    expect(report.pages).toBe(300);
    expect(contentOf(document, document.getPage(299))).toContain(hex('300'));
  });
});

describe('stampPages fit', () => {
  it('shrinks a stamp that would not fit, and leaves one that does', async () => {
    const document = await makeDocument([
      [200, 200],
      [2000, 2000],
    ]);
    const stamp: Stamp = {
      ...base,
      text: 'CONFIDENTIAL',
      anchor: 'center',
      fontSize: 100,
      fit: true,
    };
    await stampPages(document, [0, 1], () => [stamp]);
    const font = await document.embedFont(StandardFonts.Helvetica);
    const smallContent = contentOf(document, document.getPage(0));
    const fitted = Number(/ ([\d.]+) Tf/.exec(smallContent)?.[1]);
    // Fitted: the line now spans at most the 160 points between the margins.
    expect(font.widthOfTextAtSize('CONFIDENTIAL', fitted)).toBeLessThanOrEqual(160);
    expect(font.widthOfTextAtSize('CONFIDENTIAL', fitted)).toBeGreaterThan(159);
    expect(textMatrices(smallContent)[0]?.[4]).toBeCloseTo(20, 0);
    const largeContent = contentOf(document, document.getPage(1));
    expect(largeContent).toMatch(/ 100 Tf/);
    expect(textMatrices(largeContent)[0]?.[4]).toBeCloseTo(
      1000 - font.widthOfTextAtSize('CONFIDENTIAL', 100) / 2,
      3,
    );
  });

  it('writes bold text with Helvetica Bold', async () => {
    const document = await makeDocument([[300, 300]]);
    await stampPages(document, [0], () => [{ ...base, bold: true }]);
    const saved = Buffer.from(await document.save({ useObjectStreams: false })).toString('latin1');
    expect(saved).toContain('/Helvetica-Bold');
  });
});

describe('rasterizeWithCanvas', () => {
  it('reuses one 1 × 1 measuring canvas and releases every render canvas to 0 × 0', async () => {
    const made: { initial: [number, number]; width: number; height: number }[] = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        initial: [number, number];
        constructor(
          public width: number,
          public height: number,
        ) {
          this.initial = [width, height];
          made.push(this);
        }
        getContext() {
          return {
            font: '',
            fillStyle: '',
            textBaseline: 'alphabetic',
            measureText: (text: string) => ({
              width: text.length * 10,
              fontBoundingBoxAscent: 8,
              fontBoundingBoxDescent: 2,
              actualBoundingBoxLeft: 0,
              actualBoundingBoxRight: text.length * 10,
            }),
            fillText: () => undefined,
          };
        }
        async convertToBlob({ type }: { type: string }) {
          return new Blob([tinyPng() as Uint8Array<ArrayBuffer>], { type });
        }
      },
    );
    try {
      const first = await rasterizeWithCanvas('日本', {
        fontSize: 10,
        bold: false,
        color: '#000000',
      });
      const second = await rasterizeWithCanvas('東京', {
        fontSize: 12,
        bold: true,
        color: '#000000',
      });
      expect(first.width).toBeGreaterThan(0);
      expect(second.width).toBeGreaterThan(0);
      const probes = made.filter((c) => c.initial[0] === 1 && c.initial[1] === 1);
      const renders = made.filter((c) => !(c.initial[0] === 1 && c.initial[1] === 1));
      expect(probes).toHaveLength(1);
      expect(renders.length).toBeGreaterThanOrEqual(2);
      expect(renders.every((c) => c.width === 0 && c.height === 0)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('guards 0-width invisible characters to at least 1px, aligns RTL right, and clamps MAX_SIDE', async () => {
    const draws: {
      initial: [number, number];
      direction: string;
      textAlign: string;
      x: number;
    }[] = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        initial: [number, number];
        constructor(
          public width: number,
          public height: number,
        ) {
          this.initial = [width, height];
        }
        getContext() {
          const ctx = {
            font: '',
            direction: 'ltr',
            textAlign: 'start',
            fillStyle: '',
            textBaseline: 'alphabetic',
            measureText: (text: string) => {
              if (text === '\u034F') {
                return {
                  width: 0,
                  fontBoundingBoxAscent: 8,
                  fontBoundingBoxDescent: 2,
                  actualBoundingBoxLeft: 0,
                  actualBoundingBoxRight: 0,
                };
              }
              if (text === 'WIDE') {
                return {
                  width: 4096.3,
                  fontBoundingBoxAscent: 8,
                  fontBoundingBoxDescent: 2,
                  actualBoundingBoxLeft: 0,
                  actualBoundingBoxRight: 4096.3,
                };
              }
              if (ctx.textAlign === 'right') {
                return {
                  width: text.length * 10,
                  fontBoundingBoxAscent: 8,
                  fontBoundingBoxDescent: 2,
                  actualBoundingBoxLeft: text.length * 10 + 3,
                  actualBoundingBoxRight: 2,
                };
              }
              return {
                width: text.length * 10,
                fontBoundingBoxAscent: 8,
                fontBoundingBoxDescent: 2,
                actualBoundingBoxLeft: 0,
                actualBoundingBoxRight: text.length * 10,
              };
            },
            fillText: (_text: string, x: number) => {
              draws.push({
                initial: this.initial,
                direction: ctx.direction,
                textAlign: ctx.textAlign,
                x,
              });
            },
          };
          return ctx;
        }
        async convertToBlob({ type }: { type: string }) {
          return new Blob([tinyPng() as Uint8Array<ArrayBuffer>], { type });
        }
      },
    );
    try {
      vi.resetModules();
      const { rasterizeWithCanvas: freshRasterize } = await import('./raster');
      const invisible = await freshRasterize('\u034F', {
        fontSize: 10,
        bold: false,
        color: '#000000',
      });
      const rtlText = 'صفحة 3 من 10';
      const rtl = await freshRasterize(rtlText, {
        fontSize: 10,
        bold: false,
        color: '#000000',
      });
      await freshRasterize('WIDE', {
        fontSize: 10,
        bold: false,
        color: '#000000',
      });
      expect(invisible.width).toBeGreaterThan(0);
      expect(draws[0]?.initial[0]).toBeGreaterThanOrEqual(1);
      expect(draws[0]?.initial[1]).toBeGreaterThanOrEqual(1);
      expect(draws[0]?.direction).toBe('ltr');
      expect(draws[0]?.textAlign).toBe('left');
      expect(rtl.width).toBeGreaterThan(0);
      expect(draws[1]?.direction).toBe('rtl');
      expect(draws[1]?.textAlign).toBe('right');
      // Right-aligned RTL: width = (12 * 10 + 3) + 2 = 125pt -> 500px at 4x, draw x = 500 - 2*4 = 492.
      expect(draws[1]?.initial[0]).toBe(500);
      expect(draws[1]?.x).toBe(492);
      expect(draws[2]?.initial[0]).toBeLessThanOrEqual(4096);
      expect(draws[2]?.initial[1]).toBeLessThanOrEqual(4096);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
