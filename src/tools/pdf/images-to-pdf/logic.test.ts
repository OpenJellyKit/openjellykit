import { inflateSync } from 'node:zlib';
import { encode } from 'fast-png';
import { PDFDocument, PDFRawStream, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { dataUrlBytes, imageBlock, type ImageBlock } from '@/engines/pdf-compose';
import { defaultValues } from '@/lib/fields';
import { buildImagesPdf } from './build';
import {
  checkImage,
  gridFor,
  imageBuffers,
  MAX_PAGE_SIDE,
  pdfName,
  placeInCell,
  planPages,
  uprightSize,
} from './logic';
import meta from './meta';
import { fields, type Options } from './options';
import { s } from './strings';

const defaults = defaultValues(fields) as Options;
const A4 = { width: (210 / 25.4) * 72, height: (297 / 25.4) * 72 };
const mm = (value: number) => (value / 25.4) * 72;

const PNG = dataUrlBytes(
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC',
) as Uint8Array;

/** A minimal baseline JPEG header (SOI, APP1 Exif with an orientation, SOF0 w × h) and EOI. */
function jpeg(width: number, height: number, orientation = 1): Uint8Array {
  const tiff = [
    0x4d,
    0x4d,
    0x00,
    0x2a,
    0x00,
    0x00,
    0x00,
    0x08,
    0x00,
    0x01,
    0x01,
    0x12,
    0x00,
    0x03,
    0x00,
    0x00,
    0x00,
    0x01,
    0x00,
    orientation,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
  ];
  const exif = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, ...tiff];
  const app1 = [0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 0xff, ...exif];
  const sof = [
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    height >> 8,
    height & 0xff,
    width >> 8,
    width & 0xff,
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
  ];
  return new Uint8Array([0xff, 0xd8, ...app1, ...sof, 0xff, 0xd9]);
}

describe('planPages', () => {
  it('puts one image per A4 page, whole and centred, inside the margins', () => {
    const [page] = planPages([{ width: 400, height: 200 }], {
      ...defaults,
      orientation: 'portrait',
    });
    expect(page?.width).toBeCloseTo(A4.width, 1);
    expect(page?.height).toBeCloseTo(A4.height, 1);
    const item = page?.items[0];
    const room = A4.width - 2 * mm(10);
    expect(item?.width).toBeCloseTo(room, 3);
    expect(item?.height).toBeCloseTo(room / 2, 3);
    expect(item?.x).toBeCloseTo(mm(10), 3);
    expect((item?.y ?? 0) + (item?.height ?? 0) / 2).toBeCloseTo(A4.height / 2, 3);
    expect(item?.clip).toBeUndefined();
  });

  it('turns each page to suit its image when orientation is automatic', () => {
    const pages = planPages(
      [
        { width: 400, height: 200 },
        { width: 200, height: 400 },
      ],
      defaults,
    );
    expect(pages.map((page) => page.width > page.height)).toEqual([true, false]);
    const forced = planPages([{ width: 400, height: 200 }], {
      ...defaults,
      orientation: 'portrait',
    });
    expect(forced[0]?.width).toBeLessThan(forced[0]?.height ?? 0);
  });

  it('fills a cell by covering it and trimming to it', () => {
    const cell = { x: 0, y: 0, width: 100, height: 100 };
    expect(placeInCell({ width: 200, height: 100 }, cell, 'fill')).toEqual({
      x: -50,
      y: 0,
      width: 200,
      height: 100,
      clip: cell,
    });
    expect(placeInCell({ width: 200, height: 100 }, cell, 'fit')).toEqual({
      x: 0,
      y: 25,
      width: 100,
      height: 50,
    });
  });

  it('lays several images to a page in a grid, row by row from the top', () => {
    const sizes = Array.from({ length: 5 }, () => ({ width: 100, height: 100 }));
    const pages = planPages(sizes, {
      ...defaults,
      perPage: '4',
      margin: 0,
      orientation: 'portrait',
    });
    expect(pages.map((page) => page.items.map((item) => item.image))).toEqual([[0, 1, 2, 3], [4]]);
    const [first, second, third] = pages[0]?.items ?? [];
    expect(first?.y).toBe(second?.y);
    expect(first?.x).toBeLessThan(second?.x ?? 0);
    expect(third?.y).toBeLessThan(first?.y ?? 0);
    expect(gridFor(6, false)).toEqual({ columns: 2, rows: 3 });
    expect(gridFor(6, true)).toEqual({ columns: 3, rows: 2 });
    expect(gridFor(2, false)).toEqual({ columns: 1, rows: 2 });
    expect(gridFor(9, true)).toEqual({ columns: 3, rows: 3 });
  });

  it('sizes pages to each image at 96 pixels per inch, capped at 200 inches', () => {
    const [page] = planPages([{ width: 800, height: 600 }], {
      ...defaults,
      pageSize: 'image',
      margin: 0,
    });
    expect([page?.width, page?.height]).toEqual([600, 450]);
    const [huge] = planPages([{ width: 40_000, height: 20_000 }], {
      ...defaults,
      pageSize: 'image',
      margin: 0,
    });
    expect(huge?.width).toBe(MAX_PAGE_SIDE);
    expect(huge?.height).toBe(MAX_PAGE_SIDE / 2);
  });

  it('refuses no images and margins with no room left', () => {
    expect(() => planPages([], defaults)).toThrow(s.noImages);
    expect(() =>
      planPages([{ width: 1, height: 1 }], {
        ...defaults,
        pageSize: 'a5',
        perPage: '9',
        margin: 50,
      }),
    ).toThrow(s.marginsTooLarge);
  });
});

describe('uprightSize', () => {
  it('swaps sides for EXIF orientations that turn the picture', () => {
    expect(uprightSize({ pixelWidth: 4, pixelHeight: 3, orientation: 6 })).toEqual({
      width: 3,
      height: 4,
    });
    expect(uprightSize({ pixelWidth: 4, pixelHeight: 3, orientation: 3 })).toEqual({
      width: 4,
      height: 3,
    });
    expect(uprightSize({ pixelWidth: 4, pixelHeight: 3 })).toEqual({ width: 4, height: 3 });
  });
});

describe('buildImagesPdf', () => {
  it('embeds a JPEG byte for byte, reads its orientation, and keeps a PNG', async () => {
    const photo = jpeg(40, 30, 6);
    const images: ImageBlock[] = [await imageBlock(photo), await imageBlock(PNG)];
    expect(images[0]).toMatchObject({
      format: 'jpeg',
      pixelWidth: 40,
      pixelHeight: 30,
      orientation: 6,
    });
    expect(images[1]).toMatchObject({ format: 'png', pixelWidth: 1, pixelHeight: 1 });
    const plan = planPages(images.map(uprightSize), { ...defaults, fit: 'fill' });
    const bytes = await buildImagesPdf(images, plan);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(2);
    // Turned on its side by orientation 6: the 40 × 30 photo makes a portrait page.
    expect(pdf.getPage(0).getWidth()).toBeLessThan(pdf.getPage(0).getHeight());
    const streams = pdf.context
      .enumerateIndirectObjects()
      .map(([, object]) => object)
      .filter((object): object is PDFRawStream => object instanceof PDFRawStream)
      .filter((stream) => stream.dict.get(PDFName.of('Filter'))?.toString() === '/DCTDecode');
    expect(streams).toHaveLength(1);
    expect(Array.from(streams[0]?.contents ?? [])).toEqual(Array.from(photo));
  });

  it('keeps every pixel of a PNG, at 8 bits per channel, as the copy says', async () => {
    const eight = new Uint8Array([255, 0, 0, 0, 128, 255, 7, 8, 9, 250, 251, 252]);
    const sixteen = new Uint16Array([0xffff, 0x1234, 0x0001, 0x8000, 0x00ff, 0xabcd]);
    const images = [
      await imageBlock(encode({ width: 2, height: 2, data: eight, channels: 3, depth: 8 })),
      await imageBlock(encode({ width: 2, height: 1, data: sixteen, channels: 3, depth: 16 })),
    ];
    const bytes = await buildImagesPdf(images, planPages(images.map(uprightSize), defaults));
    const pdf = await PDFDocument.load(bytes);
    const pictures = pdf.context
      .enumerateIndirectObjects()
      .map(([, object]) => object)
      .filter((object): object is PDFRawStream => object instanceof PDFRawStream)
      .filter((stream) => stream.dict.get(PDFName.of('Subtype'))?.toString() === '/Image')
      .map((stream) => ({
        width: Number(stream.dict.get(PDFName.of('Width'))?.toString()),
        bits: stream.dict.get(PDFName.of('BitsPerComponent'))?.toString(),
        pixels: Array.from(inflateSync(stream.contents)),
      }));
    expect(pictures).toEqual([
      { width: 2, bits: '8', pixels: Array.from(eight) },
      { width: 2, bits: '8', pixels: Array.from(sixteen, (value) => value >> 8) },
    ]);
    // So the copy may not promise that a PNG goes in exactly as it is.
    expect(JSON.stringify(meta)).not.toMatch(/PNG[^.]*exactly as they are/);
  });

  it('reports progress page by page', async () => {
    const images = [await imageBlock(PNG), await imageBlock(PNG), await imageBlock(PNG)];
    const seen: number[] = [];
    await buildImagesPdf(images, planPages(images.map(uprightSize), defaults), (fraction) =>
      seen.push(fraction),
    );
    expect(seen).toEqual([1 / 3, 2 / 3, 1]);
  });

  it('refuses a damaged image with a message', async () => {
    const broken: ImageBlock = {
      type: 'image',
      data: new Uint8Array([0xff, 0xd8, 1, 2]),
      format: 'jpeg',
      pixelWidth: 10,
      pixelHeight: 10,
    };
    await expect(
      buildImagesPdf([broken], planPages([{ width: 10, height: 10 }], defaults)),
    ).rejects.toThrow('An image could not be added because its data is damaged.');
  });
});

describe('pdfName', () => {
  it('names one image’s PDF after it, and a set generically', () => {
    expect(pdfName(['IMG_0042.HEIC'])).toBe('IMG_0042.pdf');
    expect(pdfName(['a.jpg', 'b.jpg'])).toBe('images.pdf');
  });
});

describe('checkImage', () => {
  it('refuses, by name, a PNG with more pixels than the PDF writer can decode', () => {
    expect(() =>
      checkImage({ format: 'png', pixelWidth: 8000, pixelHeight: 5001 }, 'scan.png'),
    ).toThrow(
      'scan.png is too large to add (8000 × 5001 pixels, more than 40 megapixels). Make it smaller first.',
    );
    expect(() =>
      checkImage({ format: 'png', pixelWidth: 8000, pixelHeight: 5000 }, 'a.png'),
    ).not.toThrow();
  });

  it('lets a JPEG of any size through: it is embedded without decoding', () => {
    expect(() =>
      checkImage({ format: 'jpeg', pixelWidth: 20000, pixelHeight: 20000 }, 'b.jpg'),
    ).not.toThrow();
  });
});

describe('imageBuffers', () => {
  it('lists every buffer the images are held in, each once, to move them to the worker', () => {
    const shared = new ArrayBuffer(8);
    const own = new Uint8Array(4);
    const buffers = imageBuffers([
      { data: new Uint8Array(shared, 0, 4) },
      { data: own },
      { data: new Uint8Array(shared, 4, 4) },
    ]);
    expect(buffers).toHaveLength(2);
    expect(buffers[0]).toBe(shared);
    expect(buffers[1]).toBe(own.buffer);
  });
});
