import { deflateSync } from 'node:zlib';
import { PDFDocument, PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { buildCombinedPdf, type CombineInput } from './build';
import {
  A4,
  LETTER,
  MAX_PAGES,
  MAX_SIDE,
  checkImagePixels,
  classifyFile,
  combinedName,
  fitInside,
  planImagePages,
  pngDataLength,
  shownSize,
  uprightSize,
  type SequenceItem,
} from './logic';
import type { Options } from './options';

const MM = 72 / 25.4;
const defaults: Options = { pageSize: 'match', turnToFit: true, margin: 0 };
const image = (width: number, height: number): SequenceItem => ({
  kind: 'image',
  size: { width, height },
});
const pdf = (...pages: [number, number][]): SequenceItem => ({
  kind: 'pdf',
  pages: pages.map(([width, height]) => ({ width, height })),
});

function crc32(bytes: Uint8Array): number {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function chunk(type: string, body: Uint8Array): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length);
  const typed = Buffer.concat([Buffer.from(type, 'ascii'), body]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, crc]);
}

/** A real RGBA PNG; the right half is transparent. */
function png(width: number, height: number): Uint8Array {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * (width * 4 + 1) + 1 + x * 4;
      raw[at] = 200;
      raw[at + 3] = x < width / 2 ? 255 : 0;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', new Uint8Array(0)),
    ]),
  );
}

async function makePdf(sizes: [number, number][], rotate = 0): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const { degrees } = await import('pdf-lib');
  for (const size of sizes) document.addPage(size).setRotation(degrees(rotate));
  return document.save();
}

describe('classifyFile', () => {
  it('knows a PDF by its signature, also after leading junk', () => {
    expect(classifyFile(new TextEncoder().encode('%PDF-1.7\n'), 'a.pdf')).toEqual({ kind: 'pdf' });
    const junk = new Uint8Array(600);
    junk.set(new TextEncoder().encode('%PDF-1.4'), 500);
    expect(classifyFile(junk, 'late.pdf')).toEqual({ kind: 'pdf' });
  });

  it('knows a PNG and reads its size', () => {
    expect(classifyFile(png(30, 20), 'x.png')).toEqual({
      kind: 'image',
      format: 'png',
      size: { width: 30, height: 20 },
    });
  });

  it('knows a JPEG and a WebP by their bytes, whatever the name says', () => {
    expect(
      classifyFile(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]), 'photo.png'),
    ).toMatchObject({
      kind: 'image',
      format: 'jpeg',
    });
    const webp = new Uint8Array([
      ...new TextEncoder().encode('RIFF'),
      0,
      0,
      0,
      0,
      ...new TextEncoder().encode('WEBPVP8 '),
    ]);
    expect(classifyFile(webp, 'w.webp')).toMatchObject({ kind: 'image', format: 'webp' });
  });

  it('refuses anything else, naming the file (Unicode names kept)', () => {
    const gif = new TextEncoder().encode('GIF89a\u0001\u0000\u0001\u0000');
    expect(() => classifyFile(gif, 'anim.gif')).toThrow(
      'anim.gif is not a PDF, JPG, PNG or WebP file.',
    );
    expect(() => classifyFile(new Uint8Array(0), 'résumé 📄.txt')).toThrow(
      'résumé 📄.txt is not a PDF, JPG, PNG or WebP file.',
    );
  });
});

describe('sizes', () => {
  it('turns a page rotated a quarter, and only then', () => {
    expect(shownSize({ width: 100, height: 200, rotation: 90 })).toEqual({
      width: 200,
      height: 100,
    });
    expect(shownSize({ width: 100, height: 200, rotation: 270 })).toEqual({
      width: 200,
      height: 100,
    });
    expect(shownSize({ width: 100, height: 200, rotation: 180 })).toEqual({
      width: 100,
      height: 200,
    });
  });

  it('swaps an image for EXIF orientations 5 to 8 only', () => {
    for (const orientation of [1, 2, 3, 4]) {
      expect(uprightSize({ width: 4, height: 3 }, orientation)).toEqual({ width: 4, height: 3 });
    }
    for (const orientation of [5, 6, 7, 8]) {
      expect(uprightSize({ width: 4, height: 3 }, orientation)).toEqual({ width: 3, height: 4 });
    }
  });

  it('fits inside, centred, with proportions kept', () => {
    expect(fitInside({ width: 200, height: 100 }, { x: 0, y: 0, width: 100, height: 100 })).toEqual(
      {
        x: 0,
        y: 25,
        width: 100,
        height: 50,
      },
    );
    // Small images are scaled up to fill the space too.
    expect(fitInside({ width: 1, height: 2 }, { x: 10, y: 10, width: 100, height: 100 })).toEqual({
      x: 35,
      y: 10,
      width: 50,
      height: 100,
    });
  });

  it('refuses images over 40 million pixels, naming them', () => {
    expect(() => checkImagePixels('ok.jpg', { width: 8000, height: 5000 })).not.toThrow();
    expect(() => checkImagePixels('big.jpg', { width: 8001, height: 5000 })).toThrow(
      'big.jpg has more than 40 million pixels.',
    );
  });
});

describe('planImagePages', () => {
  it('uses the nearest PDF page before the image', () => {
    const plan = planImagePages([pdf([300, 400], [500, 700]), image(500, 700)], defaults);
    expect(plan[0]).toBeNull();
    expect(plan[1]?.page).toEqual({ width: 500, height: 700 });
    expect(plan[1]?.box).toEqual({ x: 0, y: 0, width: 500, height: 700 });
  });

  it('uses the first PDF page after it when no PDF comes before', () => {
    const plan = planImagePages(
      [image(10, 10), image(10, 10), pdf([612, 792], [100, 100])],
      defaults,
    );
    expect(plan[0]?.page).toEqual({ width: 612, height: 792 });
    expect(plan[1]?.page).toEqual({ width: 612, height: 792 });
  });

  it('falls back to A4 with no PDF at all', () => {
    const plan = planImagePages([image(100, 141)], defaults);
    expect(plan[0]?.page).toEqual(A4);
  });

  it('turns the paper for a landscape image, unless asked not to', () => {
    expect(planImagePages([pdf([600, 800]), image(400, 300)], defaults)[1]?.page).toEqual({
      width: 800,
      height: 600,
    });
    const upright = planImagePages([pdf([600, 800]), image(400, 300)], {
      ...defaults,
      turnToFit: false,
    })[1];
    expect(upright?.page).toEqual({ width: 600, height: 800 });
    expect(upright?.box).toEqual({ x: 0, y: 175, width: 600, height: 450 });
    // A square image or square paper is never turned.
    expect(planImagePages([pdf([600, 800]), image(50, 50)], defaults)[1]?.page).toEqual({
      width: 600,
      height: 800,
    });
  });

  it('uses fixed paper sizes when chosen, whatever the PDFs are', () => {
    expect(
      planImagePages([pdf([100, 100]), image(3, 4)], { ...defaults, pageSize: 'a4' })[1]?.page,
    ).toEqual(A4);
    expect(planImagePages([image(3, 4)], { ...defaults, pageSize: 'letter' })[0]?.page).toEqual(
      LETTER,
    );
  });

  it('keeps the margin, in millimetres, on every side', () => {
    const plan = planImagePages([image(100, 100)], { ...defaults, pageSize: 'letter', margin: 10 });
    const margin = 10 * MM;
    const width = 612 - 2 * margin;
    expect(plan[0]?.box.x).toBeCloseTo(margin, 6);
    expect(plan[0]?.box.width).toBeCloseTo(width, 6);
    expect(plan[0]?.box.y).toBeCloseTo((792 - width) / 2, 6);
  });

  it('holds a margin to a quarter of a small page', () => {
    const plan = planImagePages([pdf([40, 40]), image(10, 10)], { ...defaults, margin: 50 });
    expect(plan[1]?.box).toEqual({ x: 10, y: 10, width: 20, height: 20 });
  });

  it('makes a page exactly the image’s size at 96 per inch, ignoring margin', () => {
    const plan = planImagePages([image(960, 480)], { ...defaults, pageSize: 'image', margin: 20 });
    expect(plan[0]).toEqual({
      page: { width: 720, height: 360 },
      box: { x: 0, y: 0, width: 720, height: 360 },
    });
  });

  it('keeps an image-sized page within the sizes a PDF allows', () => {
    const huge = planImagePages([image(40_000, 20_000)], { ...defaults, pageSize: 'image' })[0];
    expect(huge?.page).toEqual({ width: MAX_SIDE, height: MAX_SIDE / 2 });
    const sliver = planImagePages([image(1, 2)], { ...defaults, pageSize: 'image' })[0];
    expect(sliver?.page).toEqual({ width: 3, height: 3 });
    expect(sliver?.box).toEqual({ x: 0.75, y: 0, width: 1.5, height: 3 });
  });

  it('refuses an empty list and a result over the page limit', () => {
    expect(() => planImagePages([], defaults)).toThrow('Add at least one PDF or image.');
    const many = pdf(...Array.from({ length: MAX_PAGES }, () => [10, 10] as [number, number]));
    expect(() => planImagePages([many], defaults)).not.toThrow();
    expect(() => planImagePages([many, image(1, 1)], defaults)).toThrow(ToolError);
    expect(() => planImagePages([many, image(1, 1)], defaults)).toThrow(
      'The result would have 5,001 pages; this tool makes PDFs of up to 5,000.',
    );
  });
});

describe('combinedName', () => {
  it('names the result after the first file', () => {
    expect(combinedName('Report.PDF')).toBe('Report-combined.pdf');
    expect(combinedName('photo.final.jpg')).toBe('photo.final-combined.pdf');
    expect(combinedName('Café 東京.png')).toBe('Café 東京-combined.pdf');
    expect(combinedName(undefined)).toBe('document-combined.pdf');
    expect(combinedName('.png')).toBe('document-combined.pdf');
  });
});

describe('buildCombinedPdf', () => {
  const pngBlock = (width: number, height: number) => ({
    type: 'image' as const,
    data: png(width, height),
    format: 'png' as const,
    pixelWidth: width,
    pixelHeight: height,
  });

  it('copies PDF pages and puts each image on its own page, in the order given', async () => {
    const inputs: CombineInput[] = [
      { kind: 'image', name: 'a.png', block: pngBlock(40, 30) },
      {
        kind: 'pdf',
        name: 'two.pdf',
        data: await makePdf([
          [300, 400],
          [350, 450],
        ]),
      },
      { kind: 'image', name: 'b.png', block: pngBlock(30, 40) },
      {
        kind: 'pdf',
        name: 'one.pdf',
        data: new Blob([(await makePdf([[200, 200]])) as Uint8Array<ArrayBuffer>]),
      },
    ];
    const fractions: number[] = [];
    const bytes = await buildCombinedPdf(inputs, defaults, {
      onProgress: (f) => fractions.push(f),
    });
    const result = await PDFDocument.load(bytes);
    expect(result.getPages().map((page) => [page.getWidth(), page.getHeight()])).toEqual([
      [400, 300], // before any PDF: the first PDF page after it, turned for a landscape image
      [300, 400],
      [350, 450],
      [350, 450],
      [200, 200],
    ]);
    expect(fractions.at(-1)).toBeLessThanOrEqual(1);
    expect(fractions).toEqual([...fractions].sort((a, b) => a - b));
  });

  it('copies a rotated page with its rotation and sizes an image to how it shows', async () => {
    const bytes = await buildCombinedPdf(
      [
        { kind: 'pdf', name: 'turned.pdf', data: await makePdf([[300, 500]], 90) },
        { kind: 'image', name: 'wide.png', block: pngBlock(50, 30) },
      ],
      { ...defaults, turnToFit: false },
    );
    const result = await PDFDocument.load(bytes);
    expect(result.getPage(0).getRotation().angle).toBe(90);
    expect(result.getPage(1).getSize()).toEqual({ width: 500, height: 300 });
  });

  it('builds a PDF from images alone, on A4', async () => {
    const bytes = await buildCombinedPdf(
      [{ kind: 'image', name: 'only.png', block: pngBlock(8, 8) }],
      defaults,
    );
    const result = await PDFDocument.load(bytes);
    expect(result.getPageCount()).toBe(1);
    expect(result.getPage(0).getSize()).toEqual(A4);
  });

  it('refuses a damaged PDF, naming the file', async () => {
    await expect(
      buildCombinedPdf(
        [{ kind: 'pdf', name: 'broken.pdf', data: new TextEncoder().encode('%PDF-1.7 garbage') }],
        defaults,
      ),
    ).rejects.toThrow('broken.pdf could not be read as a PDF.');
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      buildCombinedPdf([{ kind: 'image', name: 'a.png', block: pngBlock(2, 2) }], defaults, {
        signal: controller.signal,
      }),
    ).rejects.toThrow();
  });
});

/** A JPEG header pdf-lib can embed (it reads only the frame header): SOI, SOF0, EOI. */
function jpeg(width: number, height: number, tag: number): Uint8Array {
  return new Uint8Array([
    0xff,
    0xd8,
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
    0xff,
    0xfe,
    0x00,
    0x03,
    tag,
    0xff,
    0xd9,
  ]);
}

const jpegBlock = (width: number, height: number, tag: number, orientation = 1) => ({
  type: 'image' as const,
  data: jpeg(width, height, tag),
  format: 'jpeg' as const,
  pixelWidth: width,
  pixelHeight: height,
  orientation,
});

type ReadPage = ReturnType<PDFDocument['getPage']>;

/** The bytes of every image a page draws, as stored in the file. */
async function imagesOf(page: ReadPage): Promise<Uint8Array[]> {
  const { PDFDict, PDFName } = await import('pdf-lib');
  const objects = page.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict);
  if (!objects) return [];
  return objects
    .values()
    .map((value) => page.doc.context.lookup(value))
    .filter((value): value is PDFRawStream => value instanceof PDFRawStream)
    .map((stream) => stream.contents);
}

/** A page's drawing operators, as text. */
async function operatorsOf(page: ReadPage): Promise<string> {
  const { PDFArray } = await import('pdf-lib');
  const { inflateSync } = await import('node:zlib');
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
  return streams
    .map((each) => page.doc.context.lookup(each))
    .filter((value): value is PDFRawStream => value instanceof PDFRawStream)
    .map((stream) => {
      const filtered = stream.dict.toString().includes('FlateDecode');
      return Buffer.from(filtered ? inflateSync(stream.contents) : stream.contents).toString();
    })
    .join('\n');
}

describe('buildCombinedPdf: the order is the product', () => {
  it('PDF, image, PDF: every page comes from its source, in that order', async () => {
    const photo = jpegBlock(40, 30, 7);
    const bytes = await buildCombinedPdf(
      [
        {
          kind: 'pdf',
          name: 'a.pdf',
          data: await makePdf([
            [300, 400],
            [310, 400],
          ]),
        },
        { kind: 'image', name: 'photo.jpg', block: photo },
        { kind: 'pdf', name: 'b.pdf', data: await makePdf([[500, 600]]) },
      ],
      defaults,
    );
    const result = await PDFDocument.load(bytes);
    expect(result.getPageCount()).toBe(4);
    expect(result.getPages().map((each) => [each.getWidth(), each.getHeight()])).toEqual([
      [300, 400],
      [310, 400],
      [400, 310], // the last page of a.pdf, turned for a landscape photo
      [500, 600],
    ]);
    const images = await Promise.all(result.getPages().map(imagesOf));
    expect(images.map((each) => each.length)).toEqual([0, 0, 1, 0]);
    // The JPEG is the file's own bytes, untouched.
    expect(images[2]?.[0]).toEqual(photo.data);
  });

  it('image, PDF, image: each picture on its own page, sized from the PDF', async () => {
    const tall = jpegBlock(30, 40, 1);
    const wide = jpegBlock(40, 30, 2);
    const bytes = await buildCombinedPdf(
      [
        { kind: 'image', name: 'tall.jpg', block: tall },
        { kind: 'pdf', name: 'letter.pdf', data: await makePdf([[612, 792]]) },
        { kind: 'image', name: 'wide.jpg', block: wide },
      ],
      defaults,
    );
    const result = await PDFDocument.load(bytes);
    expect(result.getPages().map((each) => [each.getWidth(), each.getHeight()])).toEqual([
      [612, 792],
      [612, 792],
      [792, 612],
    ]);
    const images = await Promise.all(result.getPages().map(imagesOf));
    expect(images[0]).toEqual([tall.data]);
    expect(images[1]).toEqual([]);
    expect(images[2]).toEqual([wide.data]);
  });

  it('draws a JPEG with EXIF orientation 6 upright, on a page for its upright shape', async () => {
    // Stored 40 × 30, shown 30 × 40: a portrait page, the picture turned a quarter clockwise.
    const turned = jpegBlock(40, 30, 3, 6);
    const bytes = await buildCombinedPdf(
      [{ kind: 'image', name: 'phone.jpg', block: turned }],
      defaults,
    );
    const page = (await PDFDocument.load(bytes)).getPage(0);
    expect(page.getSize()).toEqual(A4);
    expect(await imagesOf(page)).toEqual([turned.data]);
    const operators = await operatorsOf(page);
    expect(operators).toContain('0 -1 1 0 0 1 cm');
    // Fitted upright: 30 × 40 across the full width of A4.
    const placed = /([\d.]+) 0 0 ([\d.]+) 0 ([\d.]+) cm/.exec(operators);
    expect(Number(placed?.[1])).toBeCloseTo(A4.width, 6);
    expect(Number(placed?.[2])).toBeCloseTo((A4.width * 40) / 30, 6);
    expect(Number(placed?.[3])).toBeCloseTo((A4.height - (A4.width * 40) / 30) / 2, 6);
  });
});

describe('the pdf-pages engine on a damaged file', () => {
  // A header and nothing else: pdf-lib loads it without complaint, with no catalog to find
  // pages in, and openPdf's own page count wraps the resulting TypeError as a ToolError.
  const damaged = () => new TextEncoder().encode('%PDF-1.7 garbage');

  it('openPdf turns the catalog TypeError into a ToolError naming the file', async () => {
    const { openPdf } = await import('@/engines/pdf-pages');
    const error = await openPdf(damaged(), { name: 'broken.pdf' }).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).message).toBe('broken.pdf could not be read as a PDF.');
    expect((error as ToolError).cause).toBeInstanceOf(TypeError);
  });

  it('the tool preserves the ToolError naming the file, keeping the cause', async () => {
    const error = await buildCombinedPdf(
      [{ kind: 'pdf', name: 'broken.pdf', data: damaged() }],
      defaults,
    ).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).message).toBe('broken.pdf could not be read as a PDF.');
    expect((error as ToolError).cause).toBeInstanceOf(TypeError);
  });

  it('an encrypted file keeps the engine’s own refusal', async () => {
    const encrypted = new TextEncoder().encode(
      '%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n3 0 obj\n<< /Filter /Standard /V 2 /R 3 /O <00> /U <00> /P -4 >>\nendobj\ntrailer\n<< /Root 1 0 R /Encrypt 3 0 R >>\n%%EOF\n',
    );
    const error = await buildCombinedPdf(
      [{ kind: 'pdf', name: 'locked.pdf', data: encrypted }],
      defaults,
    ).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).message).not.toBe('locked.pdf could not be read as a PDF.');
    expect((error as ToolError).message).toMatch(/locked\.pdf/);
  });
});

describe('buildCombinedPdf: a picture the PDF writer cannot read', () => {
  it('names the file when a PNG’s header is sound but its pixels are damaged', async () => {
    const sound = png(4, 4);
    // Bytes changed inside the compressed pixels, as a bad disk or transfer leaves them;
    // the chunk's checksum no longer matches.
    const damaged = sound.slice();
    damaged[43] = (damaged[43] as number) ^ 0xff;
    damaged[44] = (damaged[44] as number) ^ 0xff;
    const block = { ...pngBlockOf(damaged, 4, 4) };
    await expect(
      buildCombinedPdf(
        [
          { kind: 'image', name: 'fine.png', block: pngBlockOf(sound, 4, 4) },
          { kind: 'image', name: 'scan 2.png', block },
        ],
        defaults,
      ),
    ).rejects.toThrow('scan 2.png could not be read as an image.');
  });

  it('names a PNG that was cut short', async () => {
    const whole = png(64, 64);
    const cut = whole.slice(0, whole.length - 30);
    await expect(
      buildCombinedPdf(
        [{ kind: 'image', name: 'cut.png', block: pngBlockOf(cut, 64, 64) }],
        defaults,
      ),
    ).rejects.toThrow('cut.png could not be read as an image.');
  });

  it('names a JPEG the PDF writer refuses', async () => {
    const odd = jpeg(8, 8, 1);
    odd[11] = 2; // two colour channels: no PDF colour space has two
    await expect(
      buildCombinedPdf(
        [{ kind: 'image', name: 'odd.jpg', block: { ...jpegBlock(8, 8, 1), data: odd } }],
        defaults,
      ),
    ).rejects.toThrow('odd.jpg could not be read as an image.');
  });

  it('still takes a sound PNG', async () => {
    const bytes = await buildCombinedPdf(
      [{ kind: 'image', name: 'ok.png', block: pngBlockOf(png(64, 64), 64, 64) }],
      defaults,
    );
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
});

function pngBlockOf(data: Uint8Array, width: number, height: number) {
  return {
    type: 'image' as const,
    data,
    format: 'png' as const,
    pixelWidth: width,
    pixelHeight: height,
  };
}

describe('buildCombinedPdf: the size a PDF page shows at', () => {
  it('takes a cropped page’s visible size, not its larger media box', async () => {
    const source = await PDFDocument.create();
    source.addPage([700, 900]).setCropBox(50, 29, 595.28, 841.89);
    const bytes = await buildCombinedPdf(
      [
        { kind: 'pdf', name: 'cropped.pdf', data: await source.save() },
        { kind: 'image', name: 'after.jpg', block: jpegBlock(30, 40, 4) },
      ],
      defaults,
    );
    const result = await PDFDocument.load(bytes);
    expect(result.getPage(0).getCropBox()).toMatchObject({ width: 595.28, height: 841.89 });
    expect(result.getPage(1).getSize()).toEqual(A4);
  });

  it('takes the part of a crop box that lies on the page, and turns it with the page', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([400, 600]);
    page.setCropBox(-100, 100, 400, 200); // reaches 100 points past the left edge
    const { degrees } = await import('pdf-lib');
    page.setRotation(degrees(90));
    const bytes = await buildCombinedPdf(
      [
        { kind: 'pdf', name: 'turned.pdf', data: await source.save() },
        { kind: 'image', name: 'after.jpg', block: jpegBlock(30, 40, 5) },
      ],
      { ...defaults, turnToFit: false },
    );
    // On the page: 300 wide by 200 tall; turned a quarter, it shows 200 by 300.
    expect((await PDFDocument.load(bytes)).getPage(1).getSize()).toEqual({
      width: 200,
      height: 300,
    });
  });
});

describe('what happens to a PNG, as the page says', () => {
  /** A 16-bit RGB PNG, every pixel the same deep value. */
  function png16(width: number, height: number): Uint8Array {
    const raw = Buffer.alloc((width * 6 + 1) * height);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width * 3; x += 1)
        raw.writeUInt16BE(0x1234, y * (width * 6 + 1) + 1 + x * 2);
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 16;
    header[9] = 2;
    return new Uint8Array(
      Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(raw)),
        chunk('IEND', new Uint8Array(0)),
      ]),
    );
  }

  it('stores a 16-bit PNG at 8 bits per channel, not byte for byte', async () => {
    const data = png16(3, 2);
    const bytes = await buildCombinedPdf(
      [{ kind: 'image', name: 'deep.png', block: pngBlockOf(data, 3, 2) }],
      defaults,
    );
    const { PDFDict, PDFName, PDFNumber } = await import('pdf-lib');
    const page = (await PDFDocument.load(bytes)).getPage(0);
    const objects = page.node.Resources()?.lookup(PDFName.of('XObject'), PDFDict);
    const stream = page.doc.context.lookup(objects?.values()[0]);
    if (!(stream instanceof PDFRawStream)) throw new Error('The page draws no image.');
    expect(stream.dict.lookup(PDFName.of('BitsPerComponent'), PDFNumber).asNumber()).toBe(8);
    expect(stream.contents).not.toEqual(data);
  });

  it('the copy does not claim a PNG goes in exactly as it is', async () => {
    const meta = (await import('./meta')).default;
    const copy = [meta.intro, ...(meta.howItWorks ?? []), ...meta.faq.map((each) => each.a)].join(
      '\n',
    );
    expect(copy).not.toMatch(/JPEG and PNG files go in exactly as they are/);
    expect(copy).not.toMatch(/PNG files go in as they are/);
    expect(copy).toMatch(/8 bits per channel/);
  });
});

describe('buildCombinedPdf: a PNG whose pixel data is cut short or does not fit', () => {
  /** A PNG from its header fields and raw (filtered) scanlines, its data split over `parts` IDATs. */
  function pngOf(spec: {
    width: number;
    height: number;
    colour: number;
    depth: number;
    interlace?: number;
    deflated: Uint8Array;
    before?: Buffer[];
    parts?: number;
  }): Uint8Array {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(spec.width, 0);
    header.writeUInt32BE(spec.height, 4);
    header[8] = spec.depth;
    header[9] = spec.colour;
    header[12] = spec.interlace ?? 0;
    const parts = spec.parts ?? 1;
    const step = Math.ceil(spec.deflated.length / parts);
    const data: Buffer[] = [];
    for (let at = 0; at < spec.deflated.length; at += step) {
      data.push(chunk('IDAT', spec.deflated.subarray(at, at + step)));
    }
    return new Uint8Array(
      Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', header),
        ...(spec.before ?? []),
        ...data,
        chunk('IEND', new Uint8Array(0)),
      ]),
    );
  }

  const build = (name: string, data: Uint8Array, width: number, height: number) =>
    buildCombinedPdf([{ kind: 'image', name, block: pngBlockOf(data, width, height) }], defaults);

  it('names a PNG whose checksums and IEND are right but whose compressed pixels stop halfway', async () => {
    // 64 × 64 RGB of noise, so the compressor uses dynamic Huffman codes; half of its
    // output goes into one IDAT with a correct checksum, then IEND. The PDF library's
    // own decoder reads past the end of such data forever.
    const raw = Buffer.alloc(64 * (64 * 3 + 1));
    let seed = 1;
    for (let at = 0; at < raw.length; at += 1) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      raw[at] = at % (64 * 3 + 1) === 0 ? 0 : (seed >>> 24) & 0x3f;
    }
    const deflated = deflateSync(raw);
    expect(((deflated[2] as number) >> 1) & 3).toBe(2); // the first block: dynamic Huffman
    const cut = pngOf({
      width: 64,
      height: 64,
      colour: 2,
      depth: 8,
      deflated: deflated.subarray(0, deflated.length >> 1),
    });
    expect(cut.length).toBeGreaterThan(4400);
    await expect(build('half.png', cut, 64, 64)).rejects.toThrow(
      'half.png could not be read as an image.',
    );
  }, 10_000);

  it('refuses pixel data that inflates to far more than the header says, without keeping it', async () => {
    // 4 × 4 RGBA needs 68 bytes; this IDAT inflates to 50 MB.
    const bomb = pngOf({
      width: 4,
      height: 4,
      colour: 6,
      depth: 8,
      deflated: deflateSync(Buffer.alloc(50_000_000)),
    });
    expect(bomb.length).toBeLessThan(100_000);
    const started = performance.now();
    await expect(build('bomb.png', bomb, 4, 4)).rejects.toThrow(
      'bomb.png could not be read as an image.',
    );
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('refuses pixel data a row short', async () => {
    const short = pngOf({
      width: 4,
      height: 4,
      colour: 6,
      depth: 8,
      deflated: deflateSync(Buffer.alloc(3 * 17)),
    });
    await expect(build('short.png', short, 4, 4)).rejects.toThrow(
      'short.png could not be read as an image.',
    );
  });

  it('accepts every kind of sound PNG: interlaced, palette with tRNS, grey with alpha, 16-bit, 1-bit, several IDATs', async () => {
    const cases: [string, Uint8Array, number, number][] = [
      // Adam7, 7 × 5 RGB: the seven passes hold 4 + 4 + 7 + 14 + 13 + 30 + 44 bytes.
      [
        'interlaced',
        pngOf({
          width: 7,
          height: 5,
          colour: 2,
          depth: 8,
          interlace: 1,
          deflated: deflateSync(Buffer.alloc(116)),
        }),
        7,
        5,
      ],
      // 5 × 3 at 4 bits per index: 3 bytes a row.
      [
        'palette',
        pngOf({
          width: 5,
          height: 3,
          colour: 3,
          depth: 4,
          deflated: deflateSync(
            Buffer.from([0, 0x01, 0x20, 0x10, 0, 0x22, 0x11, 0x00, 0, 0x00, 0x12, 0x20]),
          ),
          before: [
            chunk('PLTE', new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255])),
            chunk('tRNS', new Uint8Array([0, 128])),
          ],
        }),
        5,
        3,
      ],
      [
        'grey with alpha',
        pngOf({
          width: 3,
          height: 2,
          colour: 4,
          depth: 8,
          deflated: deflateSync(Buffer.alloc(2 * 7, 0x40)),
        }),
        3,
        2,
      ],
      [
        '16-bit RGBA',
        pngOf({
          width: 3,
          height: 2,
          colour: 6,
          depth: 16,
          deflated: deflateSync(Buffer.alloc(2 * 25)),
        }),
        3,
        2,
      ],
      [
        '1-bit grey',
        pngOf({
          width: 9,
          height: 2,
          colour: 0,
          depth: 1,
          deflated: deflateSync(Buffer.alloc(2 * 3)),
        }),
        9,
        2,
      ],
      [
        'several IDATs',
        pngOf({
          width: 64,
          height: 64,
          colour: 6,
          depth: 8,
          deflated: deflateSync(Buffer.alloc(64 * 257, 7)),
          parts: 5,
        }),
        64,
        64,
      ],
    ];
    for (const [name, data, width, height] of cases) {
      const bytes = await build(`${name}.png`, data, width, height);
      expect((await PDFDocument.load(bytes)).getPageCount(), name).toBe(1);
    }
  });
});

describe('pngDataLength', () => {
  it('counts a filter byte and the packed samples of every row, per Adam7 pass', () => {
    const header = { width: 7, height: 5, colour: 2, depth: 8, interlace: 0 };
    expect(pngDataLength(header)).toBe(5 * (1 + 21));
    expect(pngDataLength({ ...header, interlace: 1 })).toBe(116);
    expect(pngDataLength({ width: 9, height: 2, colour: 0, depth: 1, interlace: 0 })).toBe(6);
    expect(pngDataLength({ width: 5, height: 3, colour: 3, depth: 4, interlace: 0 })).toBe(12);
    // One pixel interlaced lives in the first pass alone: 8 bytes of 16-bit RGBA.
    expect(pngDataLength({ width: 1, height: 1, colour: 6, depth: 16, interlace: 1 })).toBe(9);
    expect(pngDataLength({ width: 3, height: 2, colour: 4, depth: 16, interlace: 0 })).toBe(26);
  });
});
