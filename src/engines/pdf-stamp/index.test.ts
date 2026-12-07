import { deflateSync } from 'node:zlib';
import {
  PDFArray,
  PDFContentStream,
  PDFDocument,
  StandardFonts,
  degrees,
  type PDFPage,
} from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  anchorBox,
  canvasTextRasterizer,
  displaySize,
  isStandardFontText,
  mmToPt,
  parseHexColor,
  splitRuns,
  stampPages,
  STAMP_POSITIONS,
  toPageSpace,
  type Stamp,
  type TextRasterizer,
} from './index';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

/** A valid 1 by 1 PNG, so pdf-lib can embed what the fake rasterizer returns. */
function tinyPng(): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = (crcTable[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from([0, 0, 0, 0, 255]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const fakeRasterizer = () =>
  vi.fn<TextRasterizer>(async (text, style) => ({
    png: tinyPng(),
    width: [...text].length * style.size,
    height: style.size * 1.2,
    ascent: style.size * 0.9,
    descent: style.size * 0.3,
  }));

const style = { size: 10, font: 'sans', color: { r: 0, g: 0, b: 0 } } as const;
const stamp = (index: number, text: string, extra: Partial<Stamp> = {}): Stamp => ({
  ...style,
  index,
  text,
  position: 'bottom-center',
  margin: 20,
  ...extra,
});

async function makeDocument(sizes: [number, number][], rotation = 0): Promise<PDFDocument> {
  const document = await PDFDocument.create();
  for (const size of sizes) {
    const page = document.addPage(size);
    page.drawText('body', { x: 5, y: 5, size: 8 });
    if (rotation) page.setRotation(degrees(rotation));
  }
  return document;
}

/** The decoded text of each content stream of a page, in order. */
function streams(document: PDFDocument, page: PDFPage): string[] {
  const contents = page.node.Contents();
  if (!(contents instanceof PDFArray)) return [];
  return contents.asArray().map((ref) => {
    const stream = document.context.lookup(ref);
    return stream instanceof PDFContentStream ? stream.getContentsString() : '?';
  });
}

/** [a, b, c, d, e, f] of every Tm operator in a content stream. */
function textMatrices(content: string): number[][] {
  return [...content.matchAll(/((?:-?[\d.]+\s+){6})Tm/g)].map((match) =>
    (match[1] ?? '').trim().split(/\s+/).map(Number),
  );
}

const hex = (text: string) => Buffer.from(text, 'latin1').toString('hex').toUpperCase();

describe('mmToPt', () => {
  it('converts by 72 points to the inch', () => {
    expect(mmToPt(25.4)).toBeCloseTo(72);
    expect(mmToPt(0)).toBe(0);
    expect(mmToPt(210)).toBeCloseTo(595.28, 2);
  });
});

describe('parseHexColor', () => {
  it('reads six and three digit forms, with or without #', () => {
    expect(parseHexColor('#ff0000')).toEqual({ r: 1, g: 0, b: 0 });
    expect(parseHexColor('00FF00')).toEqual({ r: 0, g: 1, b: 0 });
    expect(parseHexColor('#00f')).toEqual({ r: 0, g: 0, b: 1 });
    expect(parseHexColor(' #808080 ').r).toBeCloseTo(128 / 255);
  });

  it('refuses anything else', () => {
    for (const bad of ['', '#12345', 'red', '#ggg000', '#1234567']) {
      expect(() => parseHexColor(bad)).toThrow(`“${bad}” is not a color. Use the form #1a2b3c.`);
    }
  });
});

describe('isStandardFontText', () => {
  it('accepts ASCII, Latin-1 and the WinAnsi extras', () => {
    expect(isStandardFontText('Page 1 of 20')).toBe(true);
    expect(isStandardFontText('Ñandú – “Größe” € ™ Œuvre')).toBe(true);
    expect(isStandardFontText('')).toBe(true);
  });

  it('rejects what those fonts lack', () => {
    for (const text of ['第', 'ğ', 'Ł', 'Ω', '😀', 'x̂', 'tab\there']) {
      expect(isStandardFontText(text)).toBe(false);
    }
  });

  it('agrees with what pdf-lib can encode in all three fonts', async () => {
    const document = await PDFDocument.create();
    const accepted: string[] = [];
    for (let code = 0; code <= 0x2200; code += 1) {
      const char = String.fromCodePoint(code);
      if (isStandardFontText(char)) accepted.push(char);
    }
    expect(accepted.length).toBe(95 + 96 + 27);
    for (const name of [StandardFonts.Helvetica, StandardFonts.TimesRoman, StandardFonts.Courier]) {
      const font = await document.embedFont(name);
      for (const char of accepted) expect(() => font.encodeText(char)).not.toThrow();
    }
  });
});

describe('splitRuns', () => {
  it('keeps Latin text in one font run', () => {
    expect(splitRuns('Page 3 of 10')).toEqual([{ text: 'Page 3 of 10', kind: 'font' }]);
  });

  it('separates characters the fonts lack, digits staying text', () => {
    expect(splitRuns('第 3 页')).toEqual([
      { text: '第', kind: 'image' },
      { text: ' 3 ', kind: 'font' },
      { text: '页', kind: 'image' },
    ]);
    expect(splitRuns('Seite 2 · 😀')).toEqual([
      { text: 'Seite 2 · ', kind: 'font' },
      { text: '😀', kind: 'image' },
    ]);
  });

  it('composes accents first and keeps a mark with its letter', () => {
    expect(splitRuns('Café 1')).toEqual([{ text: 'Café 1', kind: 'font' }]);
    expect(splitRuns('ax̂b')).toEqual([
      { text: 'a', kind: 'font' },
      { text: 'x̂', kind: 'image' },
      { text: 'b', kind: 'font' },
    ]);
  });

  it('draws right-to-left text as one image so its order is kept', () => {
    expect(splitRuns('صفحة 3 من 10')).toEqual([{ text: 'صفحة 3 من 10', kind: 'image' }]);
    expect(splitRuns('עמוד 2')).toEqual([{ text: 'עמוד 2', kind: 'image' }]);
  });

  it('turns line breaks and controls into spaces and returns nothing for nothing', () => {
    expect(splitRuns('a\nb\u0007c')).toEqual([{ text: 'a b c', kind: 'font' }]);
    expect(splitRuns('')).toEqual([]);
  });
});

describe('page geometry', () => {
  const page = { width: 200, height: 100 };
  const box = { width: 20, height: 10 };

  it('anchors all nine positions', () => {
    const at = Object.fromEntries(
      STAMP_POSITIONS.map((position) => [position, anchorBox(page, box, position, 5)]),
    );
    expect(at['top-left']).toEqual({ u: 5, v: 85 });
    expect(at['top-center']).toEqual({ u: 90, v: 85 });
    expect(at['top-right']).toEqual({ u: 175, v: 85 });
    expect(at['middle-left']).toEqual({ u: 5, v: 45 });
    expect(at['middle-center']).toEqual({ u: 90, v: 45 });
    expect(at['middle-right']).toEqual({ u: 175, v: 45 });
    expect(at['bottom-left']).toEqual({ u: 5, v: 5 });
    expect(at['bottom-center']).toEqual({ u: 90, v: 5 });
    expect(at['bottom-right']).toEqual({ u: 175, v: 5 });
  });

  it('swaps width and height for quarter turns', () => {
    const base = { x: 0, y: 0, width: 300, height: 400 };
    expect(displaySize({ ...base, rotation: 0 })).toEqual({ width: 300, height: 400 });
    expect(displaySize({ ...base, rotation: 90 })).toEqual({ width: 400, height: 300 });
    expect(displaySize({ ...base, rotation: -90 })).toEqual({ width: 400, height: 300 });
    expect(displaySize({ ...base, rotation: 540 })).toEqual({ width: 300, height: 400 });
  });

  it('maps displayed corners onto the right corners of the page for every rotation', () => {
    // A box offset from the origin, as crop boxes often are.
    const base = { x: 10, y: 20, width: 300, height: 400 };
    const cases = [
      { rotation: 0, bottomLeft: [10, 20], topRight: [310, 420], angle: 0 },
      // Turned clockwise for display: the page's top-left corner shows bottom-left.
      { rotation: 90, bottomLeft: [310, 20], topRight: [10, 420], angle: 90 },
      { rotation: 180, bottomLeft: [310, 420], topRight: [10, 20], angle: 180 },
      { rotation: 270, bottomLeft: [10, 420], topRight: [310, 20], angle: 270 },
    ];
    for (const { rotation, bottomLeft, topRight, angle } of cases) {
      const frame = { ...base, rotation };
      const size = displaySize(frame);
      const origin = toPageSpace(frame, 0, 0);
      const far = toPageSpace(frame, size.width, size.height);
      expect([origin.x, origin.y], `rotation ${rotation}`).toEqual(bottomLeft);
      expect([far.x, far.y], `rotation ${rotation}`).toEqual(topRight);
      expect(origin.angle).toBe(angle);
    }
  });
});

describe('stampPages', () => {
  it('writes the text as real text, centred at the bottom, over the existing content', async () => {
    const document = await makeDocument([[200, 300]]);
    const page = document.getPage(0);
    const result = await stampPages(document, [stamp(0, 'Page 1')]);
    expect(result).toEqual({ pages: 1, imageRuns: 0 });

    const content = streams(document, page);
    expect(content[0]?.trim()).toBe('q');
    expect(content[content.length - 2]?.trim()).toBe('Q');
    const last = content[content.length - 1] ?? '';
    expect(last).toContain(`<${hex('Page 1')}> Tj`);

    const font = await document.embedFont(StandardFonts.Helvetica);
    const width = font.widthOfTextAtSize('Page 1', 10);
    const descent = font.heightAtSize(10) - font.heightAtSize(10, { descender: false });
    const [matrix] = textMatrices(last);
    expect(matrix?.[0]).toBeCloseTo(1);
    expect(matrix?.[4]).toBeCloseTo((200 - width) / 2, 3);
    expect(matrix?.[5]).toBeCloseTo(20 + descent, 3);
  });

  it('stamps upright on a page turned a quarter turn', async () => {
    const document = await makeDocument([[200, 100]], 90);
    await stampPages(document, [stamp(0, '7', { position: 'bottom-left', margin: 10 })]);
    const content = streams(document, document.getPage(0));
    const [matrix] = textMatrices(content[content.length - 1] ?? '');
    // Displayed bottom edge is the page's right edge; text runs up the page.
    expect(matrix?.[0]).toBeCloseTo(0);
    expect(matrix?.[1]).toBeCloseTo(1);
    expect(matrix?.[4]).toBeLessThan(200 - 10);
    expect(matrix?.[4]).toBeGreaterThan(200 - 10 - 5);
    expect(matrix?.[5]).toBeCloseTo(10);
  });

  it('respects a crop box that does not start at the origin', async () => {
    const document = await makeDocument([[400, 400]]);
    const page = document.getPage(0);
    page.setCropBox(100, 50, 200, 300);
    await stampPages(document, [stamp(0, 'X', { position: 'top-right', margin: 0 })]);
    const content = streams(document, page);
    const [matrix] = textMatrices(content[content.length - 1] ?? '');
    const font = await document.embedFont(StandardFonts.Helvetica);
    expect(matrix?.[4]).toBeCloseTo(300 - font.widthOfTextAtSize('X', 10), 3);
    expect(matrix?.[5]).toBeLessThan(350);
    expect(matrix?.[5]).toBeGreaterThan(340);
  });

  it('refuses characters the fonts lack when there is no rasterizer', async () => {
    const document = await makeDocument([[200, 300]]);
    await expect(stampPages(document, [stamp(0, '第 1 页')])).rejects.toThrow(
      'This text has characters the built-in PDF fonts cannot draw.',
    );
  });

  it('places other scripts as images, drawing each distinct run once', async () => {
    const document = await makeDocument([
      [200, 300],
      [200, 300],
      [200, 300],
    ]);
    const rasterize = fakeRasterizer();
    const stamps = [0, 1, 2].map((index) => stamp(index, `第 ${index + 1} 页`));
    const result = await stampPages(document, stamps, { rasterize });
    expect(result).toEqual({ pages: 3, imageRuns: 6 });
    expect(rasterize.mock.calls.map(([text]) => text)).toEqual(['第', '页']);
    const last = streams(document, document.getPage(2)).at(-1) ?? '';
    expect(last).toContain(`<${hex(' 3 ')}> Tj`);
    expect(last.match(/ Do/g)).toHaveLength(2);

    const saved = await PDFDocument.load(await document.save());
    expect(saved.getPageCount()).toBe(3);
  });

  it('wraps each page once even with several stamps on it', async () => {
    const document = await makeDocument([[200, 300]]);
    await stampPages(document, [
      stamp(0, 'top', { position: 'top-left' }),
      stamp(0, 'bottom', { position: 'bottom-right' }),
    ]);
    const content = streams(document, document.getPage(0));
    expect(content.filter((text) => text.trim() === 'q')).toHaveLength(1);
    expect(content.at(-1)).toContain(`<${hex('top')}> Tj`);
    expect(content.at(-1)).toContain(`<${hex('bottom')}> Tj`);
  });

  it('skips empty text and reports progress', async () => {
    const document = await makeDocument([
      [200, 300],
      [200, 300],
    ]);
    const onProgress = vi.fn();
    const result = await stampPages(document, [stamp(0, ''), stamp(1, 'b')], { onProgress });
    expect(result.pages).toBe(1);
    expect(streams(document, document.getPage(0))).toHaveLength(1);
    expect(onProgress.mock.calls).toEqual([
      [1, 2],
      [2, 2],
    ]);
  });

  it('checks sizes, margins, pages and the abort signal', async () => {
    const document = await makeDocument([[200, 300]]);
    await expect(stampPages(document, [stamp(0, 'a', { size: 3 })])).rejects.toThrow(
      'Choose a text size between 4 and 200 points.',
    );
    await expect(stampPages(document, [stamp(0, 'a', { size: Number.NaN })])).rejects.toThrow(
      'Choose a text size',
    );
    await expect(stampPages(document, [stamp(0, 'a', { margin: -1 })])).rejects.toThrow(
      'Choose a margin between 0 and 200 millimetres.',
    );
    await expect(stampPages(document, [stamp(4, 'a')])).rejects.toThrow(RangeError);
    const controller = new AbortController();
    controller.abort();
    await expect(
      stampPages(document, [stamp(0, 'a')], { signal: controller.signal }),
    ).rejects.toThrow();
  });

  it('handles a thousand pages quickly', async () => {
    const sizes = Array.from({ length: 1000 }, () => [612, 792] as [number, number]);
    const document = await makeDocument(sizes);
    const started = performance.now();
    const stamps = sizes.map((_, index) => stamp(index, `Page ${index + 1} of 1000`));
    const result = await stampPages(document, stamps);
    expect(result.pages).toBe(1000);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe('canvasTextRasterizer', () => {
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
            direction: 'ltr',
            textAlign: 'left',
            textBaseline: 'alphabetic',
            fillStyle: '',
            measureText: (text: string) => ({
              width: text.length * 40,
              fontBoundingBoxAscent: 32,
              fontBoundingBoxDescent: 8,
            }),
            fillText: () => undefined,
          };
        }
        async convertToBlob({ type }: { type: string }) {
          return new Blob([Uint8Array.from(tinyPng())], { type });
        }
      },
    );
    try {
      const rasterize = canvasTextRasterizer();
      await rasterize('第', style);
      await rasterize('页', style);
      const probes = made.filter((c) => c.initial[0] === 1 && c.initial[1] === 1);
      const renders = made.filter((c) => !(c.initial[0] === 1 && c.initial[1] === 1));
      expect(probes).toHaveLength(1);
      expect(renders.length).toBeGreaterThanOrEqual(2);
      expect(renders.every((c) => c.width === 0 && c.height === 0)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('applies bold weight, pads overhanging glyphs, clamps vertical MAX_SIDE, and aligns RTL right', async () => {
    const draws: {
      width: number;
      height: number;
      font: string;
      direction: string;
      textAlign: string;
      x: number;
      y: number;
    }[] = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(
          public width: number,
          public height: number,
        ) {}
        getContext() {
          const ctx = {
            font: '',
            direction: 'ltr',
            textAlign: 'start',
            textBaseline: 'alphabetic',
            fillStyle: '',
            measureText: (text: string) => {
              const px = Number(/([\d.]+)px/.exec(ctx.font)?.[1] ?? 40);
              if (text === 'TALL') {
                return {
                  width: px * 0.5,
                  fontBoundingBoxAscent: px * 1.1,
                  fontBoundingBoxDescent: px * 0.3,
                  actualBoundingBoxLeft: 0,
                  actualBoundingBoxRight: px * 0.5,
                };
              }
              if (ctx.textAlign === 'right') {
                return {
                  width: text.length * px,
                  fontBoundingBoxAscent: px * 0.8,
                  fontBoundingBoxDescent: px * 0.2,
                  actualBoundingBoxLeft: text.length * px + 4,
                  actualBoundingBoxRight: 6,
                };
              }
              return {
                width: text.length * px,
                fontBoundingBoxAscent: px * 0.8,
                fontBoundingBoxDescent: px * 0.2,
                actualBoundingBoxLeft: 6,
                actualBoundingBoxRight: text.length * px + 4,
              };
            },
            fillText: (_text: string, x: number, y: number) => {
              draws.push({
                width: this.width,
                height: this.height,
                font: ctx.font,
                direction: ctx.direction,
                textAlign: ctx.textAlign,
                x,
                y,
              });
            },
          };
          return ctx;
        }
        async convertToBlob({ type }: { type: string }) {
          return new Blob([Uint8Array.from(tinyPng())], { type });
        }
      },
    );
    try {
      vi.resetModules();
      const { canvasTextRasterizer: freshRasterizer } = await import('./raster');
      const rasterize = freshRasterizer();
      await rasterize('✓', { ...style, bold: true });
      await rasterize('صفحة 3', { ...style, bold: false });
      await rasterize('TALL', { ...style, size: 1200 });

      expect(draws[0]?.font).toMatch(/^700 /);
      expect(draws[0]?.direction).toBe('ltr');
      expect(draws[0]?.textAlign).toBe('left');
      // Overhanging left (6) + right (44) -> width 50, drawn at x = 6.
      expect(draws[0]?.x).toBe(6);
      expect(draws[0]?.width).toBe(50);

      expect(draws[1]?.font).not.toMatch(/^700 /);
      expect(draws[1]?.direction).toBe('rtl');
      expect(draws[1]?.textAlign).toBe('right');
      // Right-aligned RTL: leftSpan (6*40 + 4 = 244) + rightPad (6) = 250, drawn at x = 250 - 6 = 244.
      expect(draws[1]?.width).toBe(250);
      expect(draws[1]?.x).toBe(244);

      // Vertical size 1200 * 1.4 = 1680pt (> 4096 at 4x) must clamp canvas height <= 4096.
      expect(draws[2]?.height).toBeLessThanOrEqual(4096);
      expect(draws[2]?.width).toBeLessThanOrEqual(4096);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
