import { deflateSync } from 'node:zlib';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  decodePDFRawStream,
  degrees,
} from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  checkImageSize,
  isPdf,
  placeImage,
  placeOnPage,
  placementMatrix,
  uprightRatio,
  type PlaceableImage,
} from './logic';
import type { Options } from './options';

const options = (overrides: Partial<Options> = {}): Options => ({
  pages: 'all',
  position: 'bottom-right',
  width: 20,
  margin: 10,
  opacity: 100,
  ...overrides,
});

const MM = 72 / 25.4;

function crc32(bytes: Uint8Array): number {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

/** A plain RGB PNG of the given size, filled with one color. */
function makePng(width: number, height: number): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set(new TextEncoder().encode(type), 4);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = new Uint8Array((width * 3 + 1) * height);
  for (let row = 0; row < height; row += 1) {
    for (let x = 0; x < width; x += 1) rows.set([200, 30, 60], row * (width * 3 + 1) + 1 + x * 3);
  }
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', new Uint8Array()),
  ];
  const png = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    png.set(part, at);
    at += part.length;
  }
  return png;
}

const png = (width = 40, height = 20): PlaceableImage => ({
  data: makePng(width, height),
  format: 'png',
  pixelWidth: width,
  pixelHeight: height,
});

const page = (width: number, height: number, rotation = 0, x = 0, y = 0) => ({
  x,
  y,
  width,
  height,
  rotation,
});

async function makePdf(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Vertrag – Ünterschrift ✍');
  pdf.addPage([600, 800]).drawText('One', { x: 50, y: 50 });
  pdf.addPage([600, 800]).setRotation(degrees(90));
  const cropped = pdf.addPage([600, 800]);
  cropped.setCropBox(100, 100, 300, 300);
  return pdf.save();
}

/** The operators the tool appended to a page, as text. */
function lastContent(document: PDFDocument, index: number): string {
  const contents = document.getPage(index).node.Contents();
  const ref = contents instanceof PDFArray ? contents.get(contents.size() - 1) : undefined;
  const stream = ref ? document.context.lookup(ref) : contents;
  if (!(stream instanceof PDFRawStream)) return '';
  return new TextDecoder().decode(decodePDFRawStream(stream).decode());
}

const imagesOn = (document: PDFDocument, index: number) => {
  const resources = document.getPage(index).node.Resources();
  const xobjects = resources?.lookupMaybe(PDFName.of('XObject'), PDFDict);
  return xobjects ? xobjects.keys().length : 0;
};

describe('isPdf', () => {
  it('finds the PDF header, even after some junk', () => {
    expect(isPdf(new TextEncoder().encode('%PDF-1.7\n'))).toBe(true);
    expect(isPdf(new TextEncoder().encode('\r\n  junk %PDF-1.4'))).toBe(true);
    expect(isPdf(makePng(2, 2))).toBe(false);
    expect(isPdf(new Uint8Array())).toBe(false);
  });
});

describe('checkImageSize', () => {
  it('takes images up to 50 MB and names the one over it', () => {
    expect(() => checkImageSize('logo.png', 50 * 1024 * 1024)).not.toThrow();
    expect(() => checkImageSize('huge photo.tif', 50 * 1024 * 1024 + 1)).toThrow(
      'huge photo.tif is larger than 50 MB.',
    );
  });
});

describe('uprightRatio', () => {
  it('is height over width, turned for JPEGs stored on their side', () => {
    expect(uprightRatio(png(40, 20))).toBe(0.5);
    const jpeg = { ...png(40, 20), format: 'jpeg' as const };
    expect(uprightRatio({ ...jpeg, orientation: 1 })).toBe(0.5);
    expect(uprightRatio({ ...jpeg, orientation: 3 })).toBe(0.5);
    expect(uprightRatio({ ...jpeg, orientation: 6 })).toBe(2);
    expect(uprightRatio({ ...jpeg, orientation: 8 })).toBe(2);
  });
});

describe('placeOnPage', () => {
  it('sizes by page width and anchors with the margin', () => {
    const placed = placeOnPage(page(600, 800), 0.5, options(), 1);
    expect(placed.width).toBeCloseTo(120);
    expect(placed.height).toBeCloseTo(60);
    expect(placed.u).toBeCloseTo(600 - 10 * MM - 120);
    expect(placed.v).toBeCloseTo(10 * MM);
  });

  it('centres and uses the shown size of a turned page', () => {
    const placed = placeOnPage(page(600, 800, 90), 1, options({ position: 'middle-center' }), 1);
    expect(placed.width).toBeCloseTo(160);
    expect(placed.u).toBeCloseTo(320);
    expect(placed.v).toBeCloseTo(220);
  });

  it('shrinks a tall image to fit inside the margins', () => {
    const placed = placeOnPage(page(600, 800), 10, options({ width: 100, margin: 0 }), 1);
    expect(placed.height).toBeCloseTo(800);
    expect(placed.width).toBeCloseTo(80);
  });

  it('refuses a margin that leaves no room, naming the page', () => {
    expect(() => placeOnPage(page(100, 100), 1, options({ margin: 200 }), 3)).toThrow(
      'The distance from the edge leaves no room on page 3.',
    );
  });
});

describe('placementMatrix', () => {
  const at = { u: 10, v: 20, width: 100, height: 50 };

  it('maps the unit square straight onto an upright page', () => {
    expect(placementMatrix(page(600, 800, 0, 5, 7), at)).toEqual([100, 0, 0, 50, 15, 27]);
  });

  it('turns with the page so the image reads upright', () => {
    expect(placementMatrix(page(600, 800, 90), at)).toEqual([0, 100, -50, 0, 580, 10]);
    expect(placementMatrix(page(600, 800, 180), at)).toEqual([-100, 0, 0, -50, 590, 780]);
    expect(placementMatrix(page(600, 800, 270), at)).toEqual([0, -100, 50, 0, 20, 790]);
  });
});

describe('placeImage', () => {
  it('draws the image on every page, upright, and keeps the document', async () => {
    const output = await placeImage(await makePdf(), png(), 'Contract.pdf', options());
    expect(output).toMatchObject({ name: 'Contract-with-image.pdf', pages: 3 });
    const result = await PDFDocument.load(output.data);
    expect(result.getTitle()).toBe('Vertrag – Ünterschrift ✍');
    expect(result.getPageCount()).toBe(3);
    for (const index of [0, 1, 2]) expect(imagesOn(result, index)).toBe(1);
    expect(lastContent(result, 0)).toContain('120 0 0 60');
    // The cropped page is placed on what shows: 20% of 300 points wide.
    expect(lastContent(result, 2)).toContain('60 0 0 30');
  });

  it('places only on the pages chosen, and adds transparency when asked', async () => {
    const output = await placeImage(
      await makePdf(),
      png(),
      'a.pdf',
      options({ pages: '3, 1, 1', opacity: 40 }),
    );
    expect(output.pages).toBe(2);
    const result = await PDFDocument.load(output.data);
    expect([0, 1, 2].map((index) => imagesOn(result, index))).toEqual([1, 0, 1]);
    expect(lastContent(result, 0)).toMatch(/\/GS-?\d* gs/);
  });

  it('stores the image once however many pages show it', async () => {
    const pdf = await PDFDocument.create();
    for (let index = 0; index < 200; index += 1) pdf.addPage([300, 300]);
    const image = png(400, 400);
    const output = await placeImage(await pdf.save(), image, 'many.pdf', options());
    expect(output.pages).toBe(200);
    expect(output.data.length).toBeLessThan(200 * 2000 + 100_000);
  });

  it('refuses bad page lists, options out of range and files that are not PDFs', async () => {
    const data = await makePdf();
    await expect(placeImage(data, png(), 'a.pdf', options({ pages: '9' }))).rejects.toThrow(
      '“9” goes past the end of the document.',
    );
    await expect(placeImage(data, png(), 'a.pdf', options({ width: 0 }))).rejects.toThrow(
      'The width must be from 1% to 100% of the page.',
    );
    await expect(placeImage(data, png(), 'a.pdf', options({ opacity: 1 }))).rejects.toThrow(
      'The opacity must be from 5% to 100%.',
    );
    await expect(placeImage(data, png(), 'a.pdf', options({ margin: -1 }))).rejects.toThrow(
      'The distance from the edge must be from 0 to 200 mm.',
    );
    await expect(placeImage(new Uint8Array(8), png(), 'a.pdf', options())).rejects.toThrow(
      'That file could not be read as a PDF.',
    );
  });

  it('keeps the image off pages sharing the contents, and clear of unrestored coordinates', async () => {
    const pdf = await PDFDocument.create();
    const first = pdf.addPage([600, 800]);
    const second = pdf.addPage([600, 800]);
    // Content that scales everything by two and leaves it so, shared by both pages through
    // one contents array, as some writers produce.
    const stream = pdf.context.register(pdf.context.flateStream('2 0 0 2 0 0 cm 0 0 10 10 re f'));
    const shared = pdf.context.register(pdf.context.obj([stream]));
    first.node.set(PDFName.of('Contents'), shared);
    second.node.set(PDFName.of('Contents'), shared);
    const output = await placeImage(await pdf.save(), png(), 'a.pdf', options({ pages: '1' }));
    const result = await PDFDocument.load(output.data);
    const allContent = (index: number) => {
      const contents = result.getPage(index).node.Contents();
      const refs = contents instanceof PDFArray ? contents.asArray() : [];
      return refs
        .map((ref) => result.context.lookup(ref))
        .map((item) =>
          item instanceof PDFRawStream
            ? new TextDecoder().decode(decodePDFRawStream(item).decode())
            : '',
        )
        .join('\n');
    };
    // At the image's Do, no scaling from the page's own content may still be in force.
    const tokens = allContent(0).split(/\s+/);
    let depth = 0;
    let scaledAt: number[] = [];
    let checked = false;
    for (const [at, token] of tokens.entries()) {
      if (token === 'q') depth += 1;
      if (token === 'Q') {
        depth -= 1;
        scaledAt = scaledAt.filter((level) => level <= depth);
      }
      if (token === 'cm' && tokens.slice(at - 6, at).join(' ') === '2 0 0 2 0 0') {
        scaledAt.push(depth);
      }
      if (token === 'Do') {
        expect(scaledAt).toEqual([]);
        checked = true;
      }
    }
    expect(checked).toBe(true);
    // The page that shared the contents array is left without the image.
    expect(allContent(1)).not.toContain('Do');
  });

  it('refuses an image that is not what it claims to be', async () => {
    const broken = { ...png(), data: new Uint8Array([1, 2, 3]) };
    await expect(placeImage(await makePdf(), broken, 'a.pdf', options())).rejects.toThrow();
  });
});
