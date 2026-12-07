import { unzlibSync, zlibSync } from 'fflate';
import {
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  type PDFObject,
  type PDFRef,
} from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  inspectPdf,
  openRecompressSession,
  pdfFromPageImages,
  readJpegInfo,
  recompressPdf,
  type ImageCodec,
  type RgbaImage,
} from '.';

/*
 * A stand-in for the canvas codec. Its "JPEG" has real JPEG markers (so the
 * engine's checks apply) followed by the pixels, zlib-compressed after
 * dropping low bits according to the quality: lossless at quality 1.
 */
function fakeJpeg(width: number, height: number, components: number, payload: Uint8Array) {
  const frame = 8 + components * 3;
  const head = [0xff, 0xd8, 0xff, 0xc0, frame >> 8, frame & 0xff, 8, height >> 8, height & 0xff];
  head.push(width >> 8, width & 0xff, components);
  for (let c = 0; c < components; c += 1) head.push(c + 1, 0x11, 0);
  head.push(0xff, 0xda, 0, 2);
  const out = new Uint8Array(head.length + payload.length + 2);
  out.set(head);
  out.set(payload, head.length);
  out.set([0xff, 0xd9], head.length + payload.length);
  return out;
}

function payloadOf(jpeg: Uint8Array): Uint8Array {
  for (let i = 2; i + 3 < jpeg.length; i += 1) {
    if (jpeg[i] === 0xff && jpeg[i + 1] === 0xda) return jpeg.subarray(i + 4, jpeg.length - 2);
  }
  throw new Error('no scan');
}

function makeCodec() {
  const codec = {
    decodeJpeg: vi.fn(async (bytes: Uint8Array): Promise<RgbaImage> => {
      const info = readJpegInfo(bytes);
      if (!info) throw new Error('not a JPEG');
      const samples = unzlibSync(payloadOf(bytes));
      const data = new Uint8ClampedArray(info.width * info.height * 4);
      for (let i = 0; i < info.width * info.height; i += 1) {
        for (let c = 0; c < 3; c += 1) {
          data[i * 4 + c] = samples[i * info.components + (info.components === 1 ? 0 : c)] ?? 0;
        }
        data[i * 4 + 3] = 255;
      }
      return { width: info.width, height: info.height, data };
    }),
    encodeJpeg: vi.fn(async (image: RgbaImage, quality: number): Promise<Uint8Array> => {
      const shift = 8 - Math.max(1, Math.round(quality * 8));
      const rgb = new Uint8Array(image.width * image.height * 3);
      for (let i = 0; i < image.width * image.height; i += 1) {
        for (let c = 0; c < 3; c += 1)
          rgb[i * 3 + c] = ((image.data[i * 4 + c] ?? 0) >> shift) << shift;
      }
      return fakeJpeg(image.width, image.height, 3, zlibSync(rgb, { level: 9 }));
    }),
  } satisfies ImageCodec;
  return codec;
}

/** Photo-like pixels: smooth gradients with fine noise, which Flate compresses poorly. */
function photo(width: number, height: number, channels: 1 | 3, seed = 1): Uint8Array {
  const data = new Uint8Array(width * height * channels);
  let state = seed;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      for (let c = 0; c < channels; c += 1) {
        state = (Math.imul(state, 1103515245) + 12345) >>> 0;
        const base = ((x * (c + 1) * 3 + y * 2) / (width + height)) * 200;
        data[(y * width + x) * channels + c] = (Math.floor(base) + ((state >>> 16) & 15)) & 0xff;
      }
    }
  }
  return data;
}

type ImageSpec = {
  width: number;
  height: number;
  /** Stream contents, already encoded. */
  contents: Uint8Array;
  dict: Record<string, unknown>;
};

function flateImage(
  width: number,
  height: number,
  channels: 1 | 3,
  extra: Record<string, unknown> = {},
  level: 0 | 9 = 9,
): ImageSpec {
  return {
    width,
    height,
    contents: zlibSync(photo(width, height, channels), { level }),
    dict: {
      ColorSpace: channels === 3 ? 'DeviceRGB' : 'DeviceGray',
      BitsPerComponent: 8,
      Filter: 'FlateDecode',
      ...extra,
    },
  };
}

function addImage(document: PDFDocument, spec: ImageSpec): PDFRef {
  const stream = document.context.stream(spec.contents, {
    Type: 'XObject',
    Subtype: 'Image',
    Width: spec.width,
    Height: spec.height,
    ...(spec.dict as Record<string, never>),
  });
  return document.context.register(stream);
}

/** A page of `size` points that paints each image with the content given. */
function addPage(
  document: PDFDocument,
  images: Record<string, PDFRef>,
  content: string,
  size: [number, number] = [612, 792],
): void {
  const page = document.addPage(size);
  for (const [name, ref] of Object.entries(images)) page.node.setXObject(PDFName.of(name), ref);
  page.node.set(
    PDFName.of('Contents'),
    document.context.register(document.context.stream(content)),
  );
}

async function roundTrip(document: PDFDocument): Promise<Uint8Array> {
  return document.save({ useObjectStreams: false });
}

/** The image streams of a saved PDF, by the name page `index` gives them. */
async function imagesOf(data: Uint8Array, index = 0): Promise<Record<string, PDFRawStream>> {
  const document = await PDFDocument.load(data);
  const page = document.getPage(index);
  const xobjects = page.node.Resources()?.lookup(PDFName.of('XObject'), PDFDict);
  const out: Record<string, PDFRawStream> = {};
  for (const [name, value] of xobjects?.entries() ?? []) {
    const stream = document.context.lookup(value);
    if (stream instanceof PDFRawStream) out[name.decodeText()] = stream;
  }
  return out;
}

function entry(stream: PDFRawStream, key: string): PDFObject | undefined {
  return stream.dict.get(PDFName.of(key));
}
function numberEntry(stream: PDFRawStream, key: string): number | undefined {
  const value = entry(stream, key);
  return value instanceof PDFNumber ? value.asNumber() : undefined;
}

const balanced = (codec: ImageCodec) => ({ dpi: 150, quality: 0.5, codec });

describe('recompressPdf: images', () => {
  it('downscales and re-encodes a Flate RGB image to the size it is drawn at', async () => {
    const document = await PDFDocument.create();
    const image = addImage(document, flateImage(1200, 900, 3));
    // Drawn 2 x 1.5 inches: at 150 DPI that is 300 x 225 pixels.
    addPage(document, { Im1: image }, 'q 144 0 0 108 72 72 cm /Im1 Do Q');
    const input = await roundTrip(document);
    const codec = makeCodec();

    const { bytes, report } = await recompressPdf(input, { images: balanced(codec) });

    expect(report.outcome).toBe('smaller');
    expect(bytes.length).toBeLessThan(input.length);
    expect(report.rewrittenBytes).toBe(bytes.length);
    expect(report.images).toMatchObject({ found: 1, recompressed: 1, downscaled: 1, skipped: {} });
    expect(report.images.bytesSaved).toBeGreaterThan(0);
    const { Im1 } = await imagesOf(bytes);
    expect(Im1 && entry(Im1, 'Filter')).toBe(PDFName.of('DCTDecode'));
    expect(Im1 && [numberEntry(Im1, 'Width'), numberEntry(Im1, 'Height')]).toEqual([300, 225]);
    expect(Im1 && entry(Im1, 'ColorSpace')).toBe(PDFName.of('DeviceRGB'));
    expect(Im1 && entry(Im1, 'DecodeParms')).toBeUndefined();
    expect(Im1 && readJpegInfo(Im1.contents)).toMatchObject({ width: 300, height: 225 });
  });

  it('reads a gray image through PNG predictors and keeps its pixels exactly at quality 1', async () => {
    const width = 64;
    const height = 48;
    // A smooth ramp, stored uncompressed: re-encoding it must win.
    const pixels = Uint8Array.from(
      { length: width * height },
      (_, i) => ((i % width) * 3 + Math.floor(i / width) * 5) & 0xff,
    );
    // Encode with a different PNG filter on each row, as real writers do.
    const encoded = new Uint8Array((width + 1) * height);
    for (let y = 0; y < height; y += 1) {
      const filter = y % 5;
      encoded[y * (width + 1)] = filter;
      for (let x = 0; x < width; x += 1) {
        const value = pixels[y * width + x] ?? 0;
        const left = x > 0 ? (pixels[y * width + x - 1] ?? 0) : 0;
        const up = y > 0 ? (pixels[(y - 1) * width + x] ?? 0) : 0;
        const upLeft = x > 0 && y > 0 ? (pixels[(y - 1) * width + x - 1] ?? 0) : 0;
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        const paeth = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        const predicted = [0, left, up, (left + up) >> 1, paeth][filter] ?? 0;
        encoded[y * (width + 1) + 1 + x] = (value - predicted) & 0xff;
      }
    }
    const document = await PDFDocument.create();
    const image = addImage(document, {
      width,
      height,
      contents: zlibSync(encoded, { level: 0 }),
      dict: {
        ColorSpace: 'DeviceGray',
        BitsPerComponent: 8,
        Filter: 'FlateDecode',
        DecodeParms: { Predictor: 15, Colors: 1, BitsPerComponent: 8, Columns: width },
      },
    });
    addPage(document, { Im1: image }, `${width} 0 0 ${height} 0 0 cm /Im1 Do`);
    const codec = makeCodec();

    const { bytes, report } = await recompressPdf(await roundTrip(document), {
      images: { dpi: 72, quality: 1, codec },
    });

    expect(report.images).toMatchObject({ recompressed: 1, downscaled: 0 });
    const { Im1 } = await imagesOf(bytes);
    // A canvas writes three components, so the colour space becomes RGB.
    expect(Im1 && entry(Im1, 'ColorSpace')).toBe(PDFName.of('DeviceRGB'));
    const decoded = await codec.decodeJpeg(Im1?.contents ?? new Uint8Array());
    for (let i = 0; i < width * height; i += 1) {
      expect(decoded.data[i * 4]).toBe(pixels[i]);
      expect(decoded.data[i * 4 + 2]).toBe(pixels[i]);
    }
  });

  it('re-encodes a JPEG at a lower quality, decoding it once', async () => {
    const width = 400;
    const height = 300;
    const pixels = photo(width, height, 3);
    const document = await PDFDocument.create();
    const image = addImage(document, {
      width,
      height,
      contents: fakeJpeg(width, height, 3, zlibSync(pixels, { level: 1 })),
      dict: { ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' },
    });
    addPage(document, { Im1: image }, `${width} 0 0 ${height} 0 0 cm /Im1 Do`);
    const codec = makeCodec();

    const { report, bytes } = await recompressPdf(await roundTrip(document), {
      images: { dpi: 150, quality: 0.4, codec },
    });

    expect(codec.decodeJpeg).toHaveBeenCalledTimes(1);
    expect(report.images).toMatchObject({ recompressed: 1, downscaled: 0 });
    const { Im1 } = await imagesOf(bytes);
    expect(Im1 && [numberEntry(Im1, 'Width'), numberEntry(Im1, 'Height')]).toEqual([400, 300]);
  });

  it('shrinks a soft mask by the same factor and keeps it attached', async () => {
    const document = await PDFDocument.create();
    const mask = addImage(document, flateImage(800, 600, 1, {}, 0));
    const image = addImage(document, flateImage(800, 600, 3, { SMask: mask }));
    addPage(document, { Im1: image }, '144 0 0 108 0 0 cm /Im1 Do');
    const input = await roundTrip(document);

    const { bytes, report } = await recompressPdf(input, { images: balanced(makeCodec()) });

    expect(report.images).toMatchObject({ found: 1, recompressed: 1, downscaled: 1 });
    const loaded = await PDFDocument.load(bytes);
    const { Im1 } = await imagesOf(bytes);
    const smask = loaded.context.lookup(Im1 && entry(Im1, 'SMask'));
    expect(smask).toBeInstanceOf(PDFRawStream);
    const maskStream = smask as PDFRawStream;
    expect([numberEntry(maskStream, 'Width'), numberEntry(maskStream, 'Height')]).toEqual([
      300, 225,
    ]);
    expect(entry(maskStream, 'Filter')).toBe(PDFName.of('FlateDecode'));
    expect(entry(maskStream, 'ColorSpace')).toBe(PDFName.of('DeviceGray'));
    expect(unzlibSync(maskStream.contents).length).toBe(300 * 225);
  });

  it('leaves an Indexed image untouched and counts it', async () => {
    const document = await PDFDocument.create();
    const spec = flateImage(300, 200, 1, {
      ColorSpace: ['Indexed', 'DeviceRGB', 1, document.context.obj([])],
    });
    const image = addImage(document, spec);
    addPage(document, { Im1: image }, '30 0 0 20 0 0 cm /Im1 Do');
    const codec = makeCodec();

    const { bytes, report } = await recompressPdf(await roundTrip(document), {
      images: balanced(codec),
    });

    expect(report.images).toMatchObject({
      found: 1,
      recompressed: 0,
      skipped: { 'colour-space': 1 },
    });
    expect(codec.encodeJpeg).not.toHaveBeenCalled();
    const { Im1 } = await imagesOf(bytes);
    expect(Im1?.contents).toEqual(spec.contents);
  });

  it('processes an image shown on two pages once, sized for its largest use', async () => {
    const document = await PDFDocument.create();
    const image = addImage(document, flateImage(1000, 1000, 3));
    addPage(document, { Im1: image }, '72 0 0 72 0 0 cm /Im1 Do');
    addPage(document, { Im1: image }, '216 0 0 216 0 0 cm /Im1 Do');
    const codec = makeCodec();

    const { bytes, report } = await recompressPdf(await roundTrip(document), {
      images: { dpi: 100, quality: 0.5, codec },
    });

    expect(codec.encodeJpeg).toHaveBeenCalledTimes(1);
    expect(report.images).toMatchObject({ found: 1, recompressed: 1 });
    const first = (await imagesOf(bytes, 0)).Im1;
    const second = (await imagesOf(bytes, 1)).Im1;
    expect(first && numberEntry(first, 'Width')).toBe(300);
    expect(second?.contents).toEqual(first?.contents);
  });

  it('names every kind of image it will not touch', async () => {
    const document = await PDFDocument.create();
    const cases: Record<string, ImageSpec> = {
      Mask: flateImage(64, 64, 1, { ImageMask: true, ColorSpace: undefined, BitsPerComponent: 1 }),
      Key: flateImage(64, 64, 3, { Mask: [0, 10, 0, 10, 0, 10] }),
      Dec: flateImage(64, 64, 1, { Decode: [1, 0] }),
      Bits: flateImage(64, 64, 1, { BitsPerComponent: 16 }),
      Jpx: {
        ...flateImage(64, 64, 3),
        dict: { ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'JPXDecode' },
      },
      Chain: flateImage(64, 64, 3, { Filter: ['ASCIIHexDecode', 'FlateDecode'] }),
      Cmyk: flateImage(64, 64, 3, { ColorSpace: 'DeviceCMYK' }),
      Lab: flateImage(64, 64, 3, { ColorSpace: ['Lab', {}] }),
    };
    const refs = Object.fromEntries(
      Object.entries(cases).map(([name, spec]) => [name, addImage(document, spec)]),
    );
    addPage(
      document,
      refs,
      Object.keys(refs)
        .map((name) => `q 64 0 0 64 0 0 cm /${name} Do Q`)
        .join(' '),
    );

    const { report } = await recompressPdf(await roundTrip(document), {
      images: balanced(makeCodec()),
    });

    expect(report.images.recompressed).toBe(0);
    expect(report.images.skipped).toEqual({
      mask: 1,
      masking: 1,
      'decode-array': 1,
      'bit-depth': 1,
      encoding: 2,
      'colour-space': 2,
    });
  });

  it('does not count a soft mask as an image of its own, and never re-encodes one that is also painted', async () => {
    const document = await PDFDocument.create();
    const mask = addImage(document, flateImage(64, 64, 1));
    const image = addImage(document, flateImage(64, 64, 3, { SMask: mask }));
    addPage(document, { Im1: image }, '64 0 0 64 0 0 cm /Im1 Do');
    const plain = await recompressPdf(await roundTrip(document), { images: balanced(makeCodec()) });
    expect(plain.report.images.found).toBe(1);

    addPage(document, { Im2: mask }, '64 0 0 64 0 0 cm /Im2 Do');
    const both = await recompressPdf(await roundTrip(document), { images: balanced(makeCodec()) });
    expect(both.report.images.found).toBe(2);
    expect(both.report.images.skipped.mask).toBe(1);
  });

  it('does not shrink a soft mask to fit its image when a page also paints it larger', async () => {
    const document = await PDFDocument.create();
    const mask = addImage(document, flateImage(800, 600, 1, {}, 0));
    const image = addImage(document, flateImage(800, 600, 3, { SMask: mask }));
    addPage(document, { Im1: image }, '144 0 0 108 0 0 cm /Im1 Do');
    // Painted on its own at 600 x 450 pt, which needs every one of its pixels at 150 DPI.
    addPage(document, { Im2: mask }, '600 0 0 450 0 0 cm /Im2 Do');

    const { bytes, report } = await recompressPdf(await roundTrip(document), {
      images: balanced(makeCodec()),
    });

    expect(report.images).toMatchObject({ recompressed: 1, downscaled: 1, skipped: { mask: 1 } });
    const { Im2 } = await imagesOf(bytes, 1);
    expect(Im2 && [numberEntry(Im2, 'Width'), numberEntry(Im2, 'Height')]).toEqual([800, 600]);
  });

  it('keeps an image whose re-encoding is not smaller', async () => {
    const document = await PDFDocument.create();
    const flat = new Uint8Array(16 * 16 * 3).fill(128);
    const spec: ImageSpec = {
      width: 16,
      height: 16,
      contents: zlibSync(flat, { level: 9 }),
      dict: { ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'FlateDecode' },
    };
    addPage(document, { Im1: addImage(document, spec) }, '16 0 0 16 0 0 cm /Im1 Do');
    const { report } = await recompressPdf(await roundTrip(document), {
      images: balanced(makeCodec()),
    });
    expect(report.images.skipped).toEqual({ 'not-smaller': 1 });
  });

  it('leaves images over the pixel ceiling, and damaged ones, alone', async () => {
    const document = await PDFDocument.create();
    const damaged = flateImage(200, 200, 3);
    damaged.contents = damaged.contents.subarray(0, 500);
    addPage(
      document,
      { Big: addImage(document, flateImage(300, 300, 3)), Bad: addImage(document, damaged) },
      '/Big Do /Bad Do',
    );
    const { report } = await recompressPdf(await roundTrip(document), {
      images: { ...balanced(makeCodec()), maxDecodePixels: 50_000 },
    });
    expect(report.images.skipped).toEqual({ 'too-large': 1, unreadable: 1 });
  });

  it('leaves an image alone when the codec fails', async () => {
    const document = await PDFDocument.create();
    addPage(document, { Im1: addImage(document, flateImage(300, 300, 3)) }, '/Im1 Do');
    const codec = makeCodec();
    codec.encodeJpeg.mockRejectedValueOnce(new Error('no canvas'));
    const { report } = await recompressPdf(await roundTrip(document), { images: balanced(codec) });
    expect(report.images.skipped).toEqual({ unreadable: 1 });
  });

  it('uses the page size as the bound when the content cannot be followed', async () => {
    const document = await PDFDocument.create();
    const image = addImage(document, flateImage(1000, 1000, 3));
    // A malformed cm: the scan gives up, and the 200 pt page bounds the image.
    addPage(document, { Im1: image }, '1 0 cm /Im1 Do', [200, 200]);
    const { bytes } = await recompressPdf(await roundTrip(document), {
      images: { dpi: 72, quality: 0.5, codec: makeCodec() },
    });
    const { Im1 } = await imagesOf(bytes);
    expect(Im1 && numberEntry(Im1, 'Width')).toBe(200);
  });

  it('follows form XObjects, including ones that draw each other, without hanging', async () => {
    const document = await PDFDocument.create();
    const image = addImage(document, flateImage(1000, 500, 3));
    const context = document.context;
    const formB = context.register(
      context.stream('/FmA Do', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 1, 1] }),
    );
    const formA = context.register(
      context.stream('/FmB Do 100 0 0 50 0 0 cm /Im1 Do', {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 1000, 1000],
        Matrix: [2, 0, 0, 2, 0, 0],
        Resources: { XObject: { Im1: image, FmB: formB } },
      }),
    );
    const formBStream = context.lookup(formB) as PDFRawStream;
    formBStream.dict.set(PDFName.of('Resources'), context.obj({ XObject: { FmA: formA } }));
    addPage(document, { FmA: formA }, '/FmA Do');

    const { bytes, report } = await recompressPdf(await roundTrip(document), {
      images: { dpi: 72, quality: 0.5, codec: makeCodec() },
    });
    expect(report.images.found).toBe(1);
    // Drawn at 200 x 100 pt through the form's matrix: 200 x 100 pixels at 72 DPI.
    const loaded = await PDFDocument.load(bytes);
    const resampled = loaded.context
      .enumerateIndirectObjects()
      .map(([, object]) => object)
      .find(
        (object) =>
          object instanceof PDFRawStream &&
          object.dict.get(PDFName.of('Filter')) === PDFName.of('DCTDecode'),
      );
    expect(resampled && numberEntry(resampled as PDFRawStream, 'Width')).toBe(200);
  });
});

describe('recompressPdf: structure', () => {
  async function withExtras(): Promise<Uint8Array> {
    const document = await PDFDocument.create();
    addPage(document, {}, 'BT /F1 12 Tf (Hello) Tj ET');
    addPage(document, {}, 'BT /F1 12 Tf (Hello) Tj ET');
    const { context, catalog } = document;
    document.setTitle('Quarterly report');
    document.setAuthor('Ana');
    catalog.set(
      PDFName.of('Metadata'),
      context.register(
        context.stream('<x:xmpmeta/>'.repeat(200), { Type: 'Metadata', Subtype: 'XML' }),
      ),
    );
    const [first, second] = document.getPages();
    first?.node.set(PDFName.of('Thumb'), addImage(document, flateImage(40, 50, 3)));
    first?.node.set(
      PDFName.of('PieceInfo'),
      context.obj({ Illustrator: { Private: 'x'.repeat(300) } }),
    );
    await document.attach(new TextEncoder().encode('a,b\n1,2\n'.repeat(500)), 'data.csv', {
      mimeType: 'text/csv',
    });
    document.addJavaScript('greet', 'app.alert("hi");');
    const script = context.register(context.obj({ S: 'JavaScript', JS: 'app.beep(0);' }));
    catalog.set(PDFName.of('OpenAction'), script);
    const link = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [0, 0, 10, 10],
        A: { S: 'JavaScript', JS: 'x()' },
      }),
    );
    second?.node.set(PDFName.of('Annots'), context.obj([link]));
    // An object nothing refers to.
    context.register(context.stream('orphan '.repeat(1000)));
    return document.save({ useObjectStreams: false });
  }

  it('drops unused objects and packs the rest even with every option off', async () => {
    const input = await withExtras();
    const { bytes, report } = await recompressPdf(input);
    expect(report.outcome).toBe('smaller');
    expect(report.structure.unusedObjects).toBeGreaterThanOrEqual(1);
    expect(report.structure).toMatchObject({
      metadata: false,
      thumbnails: 0,
      attachments: 0,
      scripts: 0,
      privateData: 0,
    });
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getTitle()).toBe('Quarterly report');
    expect(loaded.getPageCount()).toBe(2);
    expect(report.images.found).toBe(0);
  });

  it('removes exactly what is asked for, and counts it', async () => {
    const input = await withExtras();
    const { bytes, report } = await recompressPdf(input, {
      structure: {
        removeMetadata: true,
        removeThumbnails: true,
        removeAttachments: true,
        removeJavaScript: true,
        removePrivateData: true,
        mergeDuplicates: true,
      },
    });
    expect(report.structure).toMatchObject({
      metadata: true,
      thumbnails: 1,
      attachments: 1,
      scripts: 3,
      privateData: 1,
      mergedStreams: 1,
    });
    const loaded = await PDFDocument.load(bytes);
    const catalog = loaded.catalog;
    expect(loaded.getTitle()).toBeUndefined();
    expect(catalog.get(PDFName.of('Metadata'))).toBeUndefined();
    expect(catalog.get(PDFName.of('OpenAction'))).toBeUndefined();
    const names = catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
    expect(names?.get(PDFName.of('EmbeddedFiles'))).toBeUndefined();
    expect(names?.get(PDFName.of('JavaScript'))).toBeUndefined();
    const [first, second] = loaded.getPages();
    expect(first?.node.get(PDFName.of('Thumb'))).toBeUndefined();
    expect(first?.node.get(PDFName.of('PieceInfo'))).toBeUndefined();
    const link = loaded.context.lookup(second?.node.Annots()?.get(0), PDFDict);
    expect(link.get(PDFName.of('A'))).toBeUndefined();
    // The two identical content streams are now one.
    const contents = (await Promise.resolve([first, second])).map((page) =>
      page?.node.get(PDFName.of('Contents')),
    );
    expect(contents[0]).toBe(contents[1]);
    expect(bytes.length).toBeLessThan((await recompressPdf(input)).bytes.length);
  });
});

describe('recompressPdf: guarantees', () => {
  it('returns the original bytes when the rewrite is not smaller', async () => {
    const document = await PDFDocument.create();
    document.addPage([100, 100]);
    const input = await document.save({ useObjectStreams: true });
    const { bytes, report } = await recompressPdf(input);
    expect(report.rewrittenBytes).toBeGreaterThanOrEqual(input.length);
    expect(report.outcome).toBe('not-smaller');
    expect(bytes).toBe(input);
  });

  it('never returns more bytes than it was given', async () => {
    for (const quality of [0.1, 0.5, 1]) {
      const document = await PDFDocument.create();
      addPage(document, { Im1: addImage(document, flateImage(120, 80, 3)) }, '/Im1 Do');
      const input = await document.save();
      const { bytes } = await recompressPdf(input, {
        images: { dpi: 600, quality, codec: makeCodec() },
      });
      expect(bytes.length).toBeLessThanOrEqual(input.length);
    }
  });

  it('says when a PDF declares digital signatures', async () => {
    const document = await PDFDocument.create();
    document.addPage([100, 100]);
    const plain = await recompressPdf(await document.save());
    expect(plain.report.signed).toBe(false);
    document.catalog.set(PDFName.of('AcroForm'), document.context.obj({ Fields: [], SigFlags: 3 }));
    const signed = await recompressPdf(await document.save());
    expect(signed.report.signed).toBe(true);
    expect(await inspectPdf(await document.save())).toEqual({ pageCount: 1, signed: true });
  });

  it('refuses an encrypted PDF in plain words', async () => {
    const document = await PDFDocument.create();
    document.addPage([100, 100]);
    document.context.trailerInfo.Encrypt = document.context.register(
      document.context.obj({ Filter: 'Standard', V: 4, R: 4 }),
    );
    const failure = await recompressPdf(await document.save()).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ToolError);
    expect((failure as ToolError).message).toBe('This PDF is encrypted.');
    await expect(inspectPdf(await document.save())).rejects.toThrow('This PDF is encrypted.');
    expect((failure as ToolError).detail).toMatch(/Remove the password or the restrictions first/);
  });

  it('refuses what is not a PDF', async () => {
    const failure = await recompressPdf(new TextEncoder().encode('hello')).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(ToolError);
    expect((failure as ToolError).message).toBe('That file could not be read as a PDF.');
    const empty = await recompressPdf(new Uint8Array()).catch((error: unknown) => error);
    expect((empty as ToolError).message).toBe('That file could not be read as a PDF.');
  });

  it('stops when the signal is aborted, and reports progress per image', async () => {
    const document = await PDFDocument.create();
    const refs = {
      A: addImage(document, flateImage(200, 200, 3)),
      B: addImage(document, flateImage(200, 200, 3, {}, 0)),
    };
    addPage(document, refs, '/A Do /B Do');
    const input = await roundTrip(document);

    const events: string[] = [];
    await recompressPdf(input, {
      images: balanced(makeCodec()),
      onProgress: (event) =>
        events.push(
          `${event.stage}${event.total === undefined ? '' : ` ${event.done}/${event.total}`}`,
        ),
    });
    expect(events).toEqual([
      'reading',
      'cleaning',
      'images 0/2',
      'images 1/2',
      'images 2/2',
      'saving',
      'checking',
    ]);

    const controller = new AbortController();
    controller.abort();
    await expect(recompressPdf(input, { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

describe('pdfFromPageImages', () => {
  it('builds one page per image at the size given, and keeps a smaller original', async () => {
    const jpeg = fakeJpeg(20, 10, 3, new Uint8Array(30));
    const original = new Uint8Array(1_000_000);
    const { bytes, report } = await pdfFromPageImages(
      [
        { width: 200, height: 100, jpeg },
        { width: 100, height: 200, jpeg },
      ],
      original,
    );
    expect(report).toMatchObject({ outcome: 'smaller', pageCount: 2, originalBytes: 1_000_000 });
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPages().map((page) => [page.getWidth(), page.getHeight()])).toEqual([
      [200, 100],
      [100, 200],
    ]);

    const tiny = new Uint8Array(10);
    const kept = await pdfFromPageImages([{ width: 10, height: 10, jpeg }], tiny);
    expect(kept.report.outcome).toBe('not-smaller');
    expect(kept.bytes).toBe(tiny);
  });

  it('refuses an empty list', async () => {
    await expect(pdfFromPageImages([], new Uint8Array(1))).rejects.toThrow(
      'There are no page images to build a PDF from.',
    );
  });
});

describe('openRecompressSession', () => {
  /** Page 1: a photo with a soft mask and a second photo. Page 2: the first photo again, and a third. */
  async function threeImages() {
    const document = await PDFDocument.create();
    const mask = addImage(document, flateImage(400, 300, 1, {}, 0));
    const first = addImage(document, flateImage(800, 600, 3, { SMask: mask }));
    const second = addImage(document, flateImage(600, 600, 3));
    const third = addImage(document, flateImage(500, 400, 1));
    addPage(
      document,
      { A: first, B: second },
      'q 144 0 0 108 0 0 cm /A Do Q q 72 0 0 72 0 200 cm /B Do Q',
    );
    addPage(
      document,
      { A: first, C: third },
      'q 144 0 0 108 0 0 cm /A Do Q q 100 0 0 80 0 200 cm /C Do Q',
    );
    const input = await roundTrip(document);
    const loaded = await PDFDocument.load(input);
    const length = (ref: PDFRef) => (loaded.context.lookup(ref) as PDFRawStream).contents.length;
    return {
      input,
      lengths: {
        mask: length(mask),
        first: length(first),
        second: length(second),
        third: length(third),
      },
    };
  }

  it('measures the image data each page carries, counting a shared image once', async () => {
    const { input, lengths } = await threeImages();
    const session = await openRecompressSession(input);
    expect(session.pageCount).toBe(2);
    expect(session.imageCount).toBe(3);
    expect(session.originalBytes).toBe(input.length);
    expect(session.originalWeights).toEqual({
      pages: [
        { images: 2, bytes: lengths.first + lengths.mask + lengths.second },
        { images: 1, bytes: lengths.third },
      ],
      totalBytes: lengths.first + lengths.mask + lengths.second + lengths.third,
      shared: 1,
    });
  });

  it('gives exactly what recompressPdf gives, run after run, each from the original images', async () => {
    const { input } = await threeImages();
    const structure = { removeThumbnails: true, mergeDuplicates: true };
    const session = await openRecompressSession(input, { structure });
    const harsh = { dpi: 72, quality: 0.25, codec: makeCodec() };
    const gentle = { dpi: 200, quality: 1, codec: makeCodec() };

    const first = await session.run(harsh);
    const second = await session.run(gentle);
    const lossless = await session.run(null);
    const again = await session.run(harsh);

    const direct = (images: typeof harsh | null) => recompressPdf(input, { structure, images });
    expect(first.bytes).toEqual((await direct(harsh)).bytes);
    expect(second.bytes).toEqual((await direct(gentle)).bytes);
    expect(lossless.bytes).toEqual((await direct(null)).bytes);
    expect(again.bytes).toEqual(first.bytes);
    expect(first.report).toEqual((await direct(harsh)).report);
    expect(second.bytes.length).toBeGreaterThan(first.bytes.length);
    expect(lossless.report.images).toMatchObject({ found: 3, recompressed: 0 });
  });

  it('counts images in forms and annotation appearances on their page, and a mask that is also painted once', async () => {
    const document = await PDFDocument.create();
    const { context } = document;
    const mask = addImage(document, flateImage(300, 200, 1, {}, 0));
    const masked = addImage(document, flateImage(300, 200, 3, { SMask: mask }));
    const inForm = addImage(document, flateImage(200, 200, 3));
    const inAppearance = addImage(document, flateImage(100, 100, 3));
    const form = context.register(
      context.stream('q 100 0 0 100 0 0 cm /I Do Q', {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 100, 100],
        Resources: { XObject: { I: inForm } },
      }),
    );
    const appearance = context.register(
      context.stream('q 20 0 0 20 0 0 cm /I Do Q', {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 20, 20],
        Resources: { XObject: { I: inAppearance } },
      }),
    );
    // Page 1 paints the mask on its own; page 2 paints the image it masks, inside a form.
    addPage(document, { M: mask }, 'q 100 0 0 100 0 0 cm /M Do Q');
    addPage(
      document,
      { X: masked, F: form },
      'q 100 0 0 100 0 0 cm /X Do Q q 1 0 0 1 200 200 cm /F Do Q',
    );
    const annotation = context.register(
      context.obj({ Type: 'Annot', Subtype: 'Stamp', Rect: [0, 0, 20, 20], AP: { N: appearance } }),
    );
    document.getPage(1).node.set(PDFName.of('Annots'), context.obj([annotation]));
    const input = await roundTrip(document);
    const loaded = await PDFDocument.load(input);
    const length = (ref: PDFRef) => (loaded.context.lookup(ref) as PDFRawStream).contents.length;

    const { originalWeights } = await openRecompressSession(input);
    expect(originalWeights.pages).toEqual([
      { images: 1, bytes: length(mask) },
      { images: 3, bytes: length(masked) + length(inForm) + length(inAppearance) },
    ]);
    expect(originalWeights.totalBytes).toBe(
      length(mask) + length(masked) + length(inForm) + length(inAppearance),
    );
    expect(originalWeights.shared).toBe(0);
  });

  it('measures the weights of each rewrite, and they add up', async () => {
    const { input } = await threeImages();
    const session = await openRecompressSession(input);
    const { weights, report } = await session.run({ dpi: 72, quality: 0.25, codec: makeCodec() });
    expect(report.outcome).toBe('smaller');
    expect(weights.pages).toHaveLength(2);
    expect(weights.shared).toBe(1);
    for (const [index, page] of weights.pages.entries()) {
      expect(page.bytes).toBeLessThan(session.originalWeights.pages[index]?.bytes ?? 0);
    }
    expect(weights.totalBytes).toBe(weights.pages.reduce((sum, page) => sum + page.bytes, 0));
    const unchanged = await session.run(null);
    expect(unchanged.weights).toEqual(session.originalWeights);
  });

  it('counts merged copies once after the structure pass, and as they were before it', async () => {
    const document = await PDFDocument.create();
    const spec = flateImage(300, 200, 3);
    const one = addImage(document, spec);
    const two = addImage(document, spec);
    addPage(document, { Im1: one }, '/Im1 Do');
    addPage(document, { Im1: two }, '/Im1 Do');
    const session = await openRecompressSession(await roundTrip(document), {
      structure: { mergeDuplicates: true },
    });
    expect(session.originalWeights.pages.map((page) => page.images)).toEqual([1, 1]);
    expect(session.originalWeights.shared).toBe(0);
    expect(session.imageCount).toBe(1);
    const { weights } = await session.run(null);
    expect(weights.pages).toEqual([
      { images: 1, bytes: spec.contents.length },
      { images: 0, bytes: 0 },
    ]);
    expect(weights.shared).toBe(1);
  });

  it('reports a text-only PDF as carrying no image data', async () => {
    const document = await PDFDocument.create();
    document.addPage([200, 200]).drawText('Hello');
    const session = await openRecompressSession(await document.save());
    expect(session.imageCount).toBe(0);
    expect(session.originalWeights).toEqual({
      pages: [{ images: 0, bytes: 0 }],
      totalBytes: 0,
      shared: 0,
    });
  });

  it('refuses encrypted and unreadable files as recompressPdf does', async () => {
    const document = await PDFDocument.create();
    document.addPage([100, 100]);
    document.context.trailerInfo.Encrypt = document.context.register(
      document.context.obj({ Filter: 'Standard', V: 4, R: 4 }),
    );
    await expect(openRecompressSession(await document.save())).rejects.toThrow(
      'This PDF is encrypted.',
    );
    await expect(openRecompressSession(new TextEncoder().encode('%PDF-'))).rejects.toThrow(
      'That file could not be read as a PDF.',
    );
  });

  it('runs one rewrite at a time and stops when its signal is aborted', async () => {
    const { input } = await threeImages();
    const session = await openRecompressSession(input);
    const images = { dpi: 72, quality: 0.5, codec: makeCodec() };
    const pending = session.run(images);
    await expect(session.run(images)).rejects.toThrow('one rewrite at a time');
    await pending;
    const controller = new AbortController();
    const aborted = session.run(images, {
      signal: controller.signal,
      onProgress: (event) => {
        if (event.stage === 'images' && event.done === 1) controller.abort();
      },
    });
    await expect(aborted).rejects.toThrow();
    const after = await session.run(images);
    expect(after.bytes).toEqual((await recompressPdf(input, { images })).bytes);
  });

  it('skips the checking reopen when verify is false and still writes a valid PDF', async () => {
    const { input } = await threeImages();
    const images = { dpi: 72, quality: 0.5, codec: makeCodec() };

    const directStages: string[] = [];
    const direct = await recompressPdf(input, {
      images,
      verify: false,
      onProgress: (event) => directStages.push(event.stage),
    });
    expect(directStages).not.toContain('checking');
    expect((await PDFDocument.load(direct.bytes)).getPageCount()).toBe(2);

    const session = await openRecompressSession(input);
    const sessionStages: string[] = [];
    const probe = await session.run(images, {
      verify: false,
      onProgress: (event) => sessionStages.push(event.stage),
    });
    expect(sessionStages).not.toContain('checking');
    expect(probe.bytes).toEqual(direct.bytes);
  });

  it('handles pages with malformed Resources, Annots, MediaBox, and non-positive UserUnit', async () => {
    const document = await PDFDocument.create();
    const page = document.addPage([200, 300]);
    page.node.set(PDFName.of('Resources'), PDFName.of('NotADict'));
    page.node.set(PDFName.of('Annots'), PDFName.of('NotAnArray'));
    page.node.delete(PDFName.of('MediaBox'));
    page.node.set(PDFName.of('UserUnit'), document.context.obj(-2));
    const input = await document.save();
    const result = await recompressPdf(input, {
      structure: { removeAttachments: true },
    });
    expect(result.report.images.found).toBe(0);
    expect(result.report.structure.attachments).toBe(0);
  });
});
