import { unzlibSync } from 'fflate';
import { PDFDict, PDFDocument, PDFName, type PDFNumber, PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  CANVAS_PIXEL_LIMIT,
  checkDpi,
  createRasterPdf,
  grayPlane,
  grayscalePixels,
  invertPixels,
  lumaOf,
  parseHexColor,
  rasterSize,
  recolorPixels,
} from './index';

/** The markers pdf-lib reads from a JPEG: enough to embed, never decoded. */
function tinyJpeg(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    height >> 8,
    height & 255,
    width >> 8,
    width & 255,
    0x03,
    0x01,
    0x22,
    0x00,
    0x02,
    0x11,
    0x01,
    0x03,
    0x11,
    0x01,
    0xff,
    0xd9,
  ]);
}

function rgba(...pixels: [number, number, number, number][]): Uint8ClampedArray {
  return new Uint8ClampedArray(pixels.flat());
}

describe('rasterSize', () => {
  it('is dpi / 72 pixels per point', () => {
    // US Letter at 150 DPI: 8.5 × 11 inches.
    expect(rasterSize(612, 792, 150)).toEqual({
      width: 1275,
      height: 1650,
      scale: 150 / 72,
      dpi: 150,
      reduced: false,
    });
    expect(rasterSize(595.28, 841.89, 72)).toMatchObject({ width: 595, height: 842 });
  });

  it('reduces a page that would exceed the canvas ceiling, and says so', () => {
    // A3 at 300 DPI is 3508 × 4961 = 17.4 million pixels.
    const size = rasterSize(841.89, 1190.55, 300);
    expect(size.reduced).toBe(true);
    expect(size.width * size.height).toBeLessThanOrEqual(CANVAS_PIXEL_LIMIT);
    expect(size.width * size.height).toBeGreaterThan(CANVAS_PIXEL_LIMIT * 0.99);
    expect(size.dpi).toBeGreaterThanOrEqual(293);
    expect(size.dpi).toBeLessThan(300);
  });

  it('keeps every side within 16,384 pixels, however thin the page', () => {
    const size = rasterSize(14_400, 3, 600, 10 ** 9);
    expect(size.reduced).toBe(true);
    expect(size.width).toBeLessThanOrEqual(16_384);
    expect(size.height).toBeGreaterThanOrEqual(1);
  });

  it('never returns a zero side', () => {
    expect(rasterSize(0.1, 0.1, 36)).toMatchObject({ width: 1, height: 1 });
  });

  it('refuses broken page sizes and resolutions in words', () => {
    expect(() => rasterSize(0, 792, 150)).toThrow('A page of this PDF has no usable size.');
    expect(() => rasterSize(Number.NaN, 792, 150)).toThrow('no usable size');
    expect(() => rasterSize(612, -1, 150)).toThrow('no usable size');
    expect(() => rasterSize(612, 792, 20)).toThrow('Choose a resolution between 36 and 600 DPI.');
    expect(() => checkDpi(601)).toThrow('between 36 and 600');
    expect(() => checkDpi(Number.POSITIVE_INFINITY)).toThrow('between 36 and 600');
    expect(() => checkDpi(36)).not.toThrow();
  });
});

describe('pixels', () => {
  it('grays with the BT.601 weights, keeping white, black and alpha exact', () => {
    const data = rgba(
      [255, 255, 255, 255],
      [0, 0, 0, 128],
      [255, 0, 0, 255],
      [0, 255, 0, 255],
      [0, 0, 255, 0],
    );
    grayscalePixels(data);
    // 0.299 × 255 = 76.2, 0.587 × 255 = 149.7, 0.114 × 255 = 29.1
    expect([...data]).toEqual([
      255, 255, 255, 255, 0, 0, 0, 128, 76, 76, 76, 255, 150, 150, 150, 255, 29, 29, 29, 0,
    ]);
  });

  it('gives the same gray as a one-byte plane', () => {
    const data = rgba([255, 0, 0, 255], [10, 20, 30, 0], [255, 255, 255, 255]);
    expect([...grayPlane(data)]).toEqual([76, 18, 255]);
    expect(lumaOf({ r: 10, g: 20, b: 30 })).toBe(18);
    expect(grayPlane(new Uint8ClampedArray(0)).length).toBe(0);
  });

  it('inverts color channels and leaves alpha', () => {
    const data = rgba([255, 255, 255, 255], [0, 128, 200, 77]);
    invertPixels(data);
    expect([...data]).toEqual([0, 0, 0, 255, 255, 127, 55, 77]);
    invertPixels(data);
    expect([...data]).toEqual([255, 255, 255, 255, 0, 128, 200, 77]);
  });

  it('maps white to the paper color and black to the ink color', () => {
    const paper = { r: 18, g: 18, b: 18 };
    const ink = { r: 230, g: 220, b: 200 };
    const data = rgba([255, 255, 255, 255], [0, 0, 0, 255], [128, 128, 128, 9]);
    recolorPixels(data, paper, ink);
    expect([...data.slice(0, 8)]).toEqual([18, 18, 18, 255, 230, 220, 200, 255]);
    // Halfway gray lands halfway between ink and paper.
    expect([...data.slice(8)]).toEqual([
      Math.round(230 + ((18 - 230) * 128) / 255),
      Math.round(220 + ((18 - 220) * 128) / 255),
      Math.round(200 + ((18 - 200) * 128) / 255),
      9,
    ]);
  });

  it('recoloring with white paper and black ink is plain grayscale', () => {
    const a = rgba([200, 30, 90, 255], [12, 250, 7, 255]);
    const b = a.slice();
    recolorPixels(a, { r: 255, g: 255, b: 255 }, { r: 0, g: 0, b: 0 });
    grayscalePixels(b);
    expect([...a]).toEqual([...b]);
  });

  it('reads #rrggbb colors and refuses anything else', () => {
    expect(parseHexColor('#1E1e1e')).toEqual({ r: 30, g: 30, b: 30 });
    expect(parseHexColor(' ffffff ')).toEqual({ r: 255, g: 255, b: 255 });
    expect(() => parseHexColor('#fff')).toThrow('“#fff” is not a color in #rrggbb form.');
    expect(() => parseHexColor('rgb(0,0,0)')).toThrow('#rrggbb');
    expect(() => parseHexColor('')).toThrow('#rrggbb');
  });
});

describe('createRasterPdf', () => {
  it('writes one JPEG page per call, at the size given', async () => {
    const writer = await createRasterPdf();
    await writer.addPage(612, 792, { kind: 'jpeg', bytes: tinyJpeg(1275, 1650) });
    await writer.addPage(842, 595, { kind: 'jpeg', bytes: tinyJpeg(100, 70) });
    expect(writer.pageCount).toBe(2);
    const document = await PDFDocument.load(await writer.save());
    expect(document.getPages().map((page) => page.getSize())).toEqual([
      { width: 612, height: 792 },
      { width: 842, height: 595 },
    ]);
  });

  it('stores gray pixels losslessly as a DeviceGray image', async () => {
    const pixels = new Uint8Array([0, 64, 128, 255, 10, 20]);
    const writer = await createRasterPdf();
    await writer.addPage(300, 200, { kind: 'gray', width: 3, height: 2, pixels });
    const document = await PDFDocument.load(await writer.save());
    const page = document.getPage(0);
    const xobjects = page.node.Resources()?.lookup(PDFName.of('XObject'), PDFDict);
    const ref = xobjects?.values()[0];
    const stream = document.context.lookup(ref);
    if (!(stream instanceof PDFRawStream)) throw new Error('expected a stream');
    expect(stream.dict.get(PDFName.of('ColorSpace'))).toBe(PDFName.of('DeviceGray'));
    expect((stream.dict.get(PDFName.of('Width')) as PDFNumber).asNumber()).toBe(3);
    expect((stream.dict.get(PDFName.of('BitsPerComponent')) as PDFNumber).asNumber()).toBe(8);
    expect([...unzlibSync(stream.contents)]).toEqual([...pixels]);
  });

  it('refuses mismatched pixels, broken sizes and an empty document', async () => {
    const writer = await createRasterPdf();
    await expect(
      writer.addPage(10, 10, { kind: 'gray', width: 3, height: 2, pixels: new Uint8Array(5) }),
    ).rejects.toThrow('A page image does not match the size it says it has.');
    await expect(writer.addPage(0, 10, { kind: 'jpeg', bytes: tinyJpeg(1, 1) })).rejects.toThrow(
      'no usable size',
    );
    await expect(writer.save()).rejects.toThrow('There are no pages to write.');
  });

  it('handles a long document', async () => {
    const writer = await createRasterPdf();
    const bytes = tinyJpeg(10, 10);
    for (let i = 0; i < 500; i += 1) await writer.addPage(100, 100, { kind: 'jpeg', bytes });
    const document = await PDFDocument.load(await writer.save());
    expect(document.getPageCount()).toBe(500);
  });
});
