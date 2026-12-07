/* eslint-disable toolbox/no-hardcoded-strings -- every string here is a PDF dictionary name (Width, Filter, SMask), not text anyone reads. */
/**
 * The lossy part: find the images the pages paint and how large, decide which
 * are safe to re-encode, and replace each with a smaller JPEG when, and only
 * when, the new stream is smaller than the old one.
 */
import type { PDFContext, PDFDict, PDFDocument, PDFObject, PDFRawStream, PDFRef } from 'pdf-lib';
import { scanContent, IDENTITY, type Matrix, type ScanBudget, type ScanHost } from './content-scan';
import type * as FflateModule from 'fflate';
import type { PdfLib } from './graph';
import { inflateCapped } from './inflate';
import { readJpegInfo } from './jpeg-info';
import { encodedLength, undoPredictor, type PredictorParams } from './predictor';
import { downscale, fromRgba, toRgba, type Raster } from './resample';

type Fflate = typeof FflateModule;

/** RGBA pixels, as a canvas holds them. */
export type RgbaImage = { width: number; height: number; data: Uint8ClampedArray };

/**
 * Pixel decoding and encoding, supplied by the caller: canvas functions in a
 * browser, a fake in tests. Either may throw; the image is then left alone.
 */
export type ImageCodec = {
  decodeJpeg(bytes: Uint8Array): Promise<RgbaImage>;
  /** `quality` is 0 to 1. Must return a JPEG. */
  encodeJpeg(image: RgbaImage, quality: number): Promise<Uint8Array>;
};

/** Why an image was left as it was. */
export type SkipReason =
  | 'colour-space'
  | 'encoding'
  | 'bit-depth'
  | 'mask'
  | 'masking'
  | 'decode-array'
  | 'too-large'
  | 'unusual-jpeg'
  | 'unreadable'
  | 'not-smaller';

export type ImageSettings = {
  dpi: number;
  quality: number;
  codec: ImageCodec;
  maxDecodePixels: number;
  maxEncodePixels: number;
};

export type Size = { width: number; height: number };

/** A painted image and every size, in points, it is known to be painted at. */
export type Candidate = { ref: PDFRef; sizes: Size[] };

/** Resampling below this factor is worth it; above it the loss outweighs the gain. */
const WORTH_RESAMPLING = 0.9;
/** Content streams larger than this, once inflated, are not scanned. */
const MAX_CONTENT_BYTES = 64 * 1024 * 1024;

const namesCache = new WeakMap<PdfLib, ReturnType<typeof buildNames>>();

function buildNames(lib: PdfLib) {
  const n = (name: string) => lib.PDFName.of(name);
  return {
    Subtype: n('Subtype'),
    Image: n('Image'),
    Form: n('Form'),
    XObject: n('XObject'),
    Resources: n('Resources'),
    Matrix: n('Matrix'),
    Width: n('Width'),
    Height: n('Height'),
    BitsPerComponent: n('BitsPerComponent'),
    ColorSpace: n('ColorSpace'),
    DeviceRGB: n('DeviceRGB'),
    DeviceGray: n('DeviceGray'),
    ICCBased: n('ICCBased'),
    N: n('N'),
    Filter: n('Filter'),
    DecodeParms: n('DecodeParms'),
    FlateDecode: n('FlateDecode'),
    DCTDecode: n('DCTDecode'),
    ImageMask: n('ImageMask'),
    Mask: n('Mask'),
    SMask: n('SMask'),
    Decode: n('Decode'),
    Matte: n('Matte'),
    Predictor: n('Predictor'),
    Colors: n('Colors'),
    Columns: n('Columns'),
    ColorTransform: n('ColorTransform'),
    Length: n('Length'),
    DL: n('DL'),
    UserUnit: n('UserUnit'),
    AP: n('AP'),
    Annots: n('Annots'),
    Contents: n('Contents'),
  };
}

function names(lib: PdfLib) {
  let cached = namesCache.get(lib);
  if (!cached) {
    cached = buildNames(lib);
    namesCache.set(lib, cached);
  }
  return cached;
}
type Names = ReturnType<typeof buildNames>;

function numberOf(lib: PdfLib, context: PDFContext, value: PDFObject | undefined): number | null {
  const resolved = context.lookup(value);
  return resolved instanceof lib.PDFNumber ? resolved.asNumber() : null;
}

/** The one filter of a stream: a name, 'none', or null for a chain. */
function singleFilter(lib: PdfLib, context: PDFContext, dict: PDFDict, N: Names) {
  const filter = context.lookup(dict.get(N.Filter));
  const params = context.lookup(dict.get(N.DecodeParms));
  if (filter === undefined) return { filter: 'none' as const, params: undefined };
  if (filter instanceof lib.PDFName) {
    return { filter, params: params instanceof lib.PDFDict ? params : undefined };
  }
  if (filter instanceof lib.PDFArray) {
    if (filter.size() === 0) return { filter: 'none' as const, params: undefined };
    const only = context.lookup(filter.get(0));
    if (filter.size() !== 1 || !(only instanceof lib.PDFName)) return null;
    const first = params instanceof lib.PDFArray ? context.lookup(params.get(0)) : params;
    return { filter: only, params: first instanceof lib.PDFDict ? first : undefined };
  }
  return null;
}

/** Decoded bytes of a content stream (no filter or Flate only), or null. */
function contentBytes(
  lib: PdfLib,
  fflate: Fflate,
  context: PDFContext,
  value: PDFObject | undefined,
  N: Names,
): Uint8Array | null {
  const object = context.lookup(value);
  if (object === undefined) return new Uint8Array(0);
  const streams: PDFObject[] =
    object instanceof lib.PDFArray ? object.asArray() : [object as PDFObject];
  const parts: Uint8Array[] = [];
  let total = 0;
  for (const item of streams) {
    const stream = context.lookup(item);
    if (!(stream instanceof lib.PDFRawStream)) return null;
    const filter = singleFilter(lib, context, stream.dict, N);
    let bytes: Uint8Array | null = null;
    if (filter?.filter === 'none') bytes = stream.contents;
    else if (filter?.filter === N.FlateDecode && !filter.params) {
      bytes = inflateCapped(fflate, stream.contents, MAX_CONTENT_BYTES - total);
    }
    if (!bytes || bytes.length + 1 > MAX_CONTENT_BYTES - total) return null;
    total += bytes.length + 1;
    parts.push(bytes);
  }
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    joined[offset + part.length] = 0x0a;
    offset += part.length + 1;
  }
  return joined;
}

function matrixOf(lib: PdfLib, context: PDFContext, value: PDFObject | undefined): Matrix | null {
  const array = context.lookup(value);
  if (array === undefined) return IDENTITY;
  if (!(array instanceof lib.PDFArray) || array.size() !== 6) return null;
  const values = array.asArray().map((item) => numberOf(lib, context, item));
  if (values.some((v) => v === null)) return null;
  return values as unknown as Matrix;
}

/**
 * Every image painted by the pages, through form XObjects and annotation
 * appearances, with the sizes it is painted at. Where a page's content cannot
 * be followed with certainty, the page's own size stands in as the bound.
 * Also counts how many images use each mask.
 */
export function collectImages(
  lib: PdfLib,
  fflate: Fflate,
  document: PDFDocument,
  options: { measureSizes?: boolean } = {},
): {
  candidates: Map<PDFRef, Candidate>;
  maskUses: Map<PDFRef, number>;
  /** The images each page carries (its resources, forms followed, and annotation appearances), in page order. */
  pages: PDFRef[][];
} {
  const { context } = document;
  const N = names(lib);
  const measureSizes = options.measureSizes ?? true;
  const candidates = new Map<PDFRef, Candidate>();
  const pages: PDFRef[][] = [];
  const budget: ScanBudget = { tokens: 50_000_000 };
  const forms = new Map<PDFRef, Uint8Array | null>();

  const candidate = (ref: PDFRef): Candidate => {
    let found = candidates.get(ref);
    if (!found) {
      found = { ref, sizes: [] };
      candidates.set(ref, found);
    }
    return found;
  };

  const xobjects = (resources: PDFDict | null): PDFDict | null => {
    const dict = resources ? context.lookup(resources.get(N.XObject)) : undefined;
    return dict instanceof lib.PDFDict ? dict : null;
  };

  /** Images reachable through a resource dictionary, forms followed, cycle-safe. */
  const imagesIn = (resources: PDFDict | null, into: Set<PDFRef>, seen: Set<PDFRef>): void => {
    const dict = xobjects(resources);
    if (!dict) return;
    for (const value of dict.values()) {
      if (!(value instanceof lib.PDFRef) || seen.has(value)) continue;
      seen.add(value);
      const stream = context.lookup(value);
      if (!(stream instanceof lib.PDFStream)) continue;
      const subtype = stream.dict.get(N.Subtype);
      if (subtype === N.Image) into.add(value);
      else if (subtype === N.Form) {
        const inner = context.lookup(stream.dict.get(N.Resources));
        imagesIn(inner instanceof lib.PDFDict ? inner : resources, into, seen);
      }
    }
  };

  const host: ScanHost<PDFDict | null, PDFRef> = {
    xobject(name, resources) {
      const ref = xobjects(resources)?.get(lib.PDFName.of(name));
      if (!(ref instanceof lib.PDFRef)) return null;
      const stream = context.lookup(ref);
      if (!(stream instanceof lib.PDFStream)) return null;
      const subtype = stream.dict.get(N.Subtype);
      if (subtype === N.Image) return { kind: 'image', key: ref };
      if (subtype !== N.Form) return null;
      if (!forms.has(ref)) forms.set(ref, contentBytes(lib, fflate, context, ref, N));
      const matrix = matrixOf(lib, context, stream.dict.get(N.Matrix));
      const inner = context.lookup(stream.dict.get(N.Resources));
      return {
        kind: 'form',
        key: ref,
        content: matrix ? (forms.get(ref) ?? null) : null,
        matrix: matrix ?? IDENTITY,
        resources: inner instanceof lib.PDFDict ? inner : null,
      };
    },
    image(key, width, height) {
      if (width > 0.01 && height > 0.01) candidate(key).sizes.push({ width, height });
    },
  };

  for (const page of document.getPages()) {
    const node = page.node;
    let resources: PDFDict | null = null;
    try {
      resources = node.Resources() ?? null;
    } catch {
      const rawResources = context.lookup(node.get(N.Resources));
      resources = rawResources instanceof lib.PDFDict ? rawResources : null;
    }

    const painted = new Set<PDFRef>();
    imagesIn(resources, painted, new Set());

    // Only compute MediaBox/UserUnit and inflate/scan content streams when sizing images.
    let bound: Size | null = null;
    const pageBound = (): Size => {
      if (bound) return bound;
      const rawUnit = numberOf(lib, context, node.get(N.UserUnit));
      const unit = rawUnit !== null && Number.isFinite(rawUnit) && rawUnit > 0 ? rawUnit : 1;
      let boxWidth = 612;
      let boxHeight = 792;
      try {
        const box = page.getMediaBox();
        const absW = Math.abs(box.width);
        const absH = Math.abs(box.height);
        if (Number.isFinite(absW) && absW > 0 && Number.isFinite(absH) && absH > 0) {
          boxWidth = absW;
          boxHeight = absH;
        }
      } catch {
        // Missing or malformed MediaBox: fall back to US Letter dimensions.
      }
      bound = { width: boxWidth * unit, height: boxHeight * unit };
      return bound;
    };

    if (painted.size > 0) {
      if (measureSizes) {
        const rawUnit = numberOf(lib, context, node.get(N.UserUnit));
        const unit = rawUnit !== null && Number.isFinite(rawUnit) && rawUnit > 0 ? rawUnit : 1;
        const content = contentBytes(lib, fflate, context, node.get(N.Contents), N);
        const reliable =
          content !== null &&
          scanContent(content, resources, [unit, 0, 0, unit, 0, 0], host, budget);
        const fallback = reliable ? null : pageBound();
        for (const ref of painted) {
          const found = candidate(ref);
          if (fallback) found.sizes.push(fallback);
        }
      } else {
        for (const ref of painted) candidate(ref);
      }
    }

    // Annotation appearances are drawn inside the annotation's rectangle, on the page.
    const annotsObj = context.lookup(node.get(N.Annots));
    const annots = annotsObj instanceof lib.PDFArray ? annotsObj : undefined;
    for (const annotValue of annots?.asArray() ?? []) {
      const annot = context.lookup(annotValue);
      const appearances =
        annot instanceof lib.PDFDict ? context.lookup(annot.get(N.AP)) : undefined;
      if (!(appearances instanceof lib.PDFDict)) continue;
      const shown = new Set<PDFRef>();
      for (const state of appearances.values()) {
        const target = context.lookup(state);
        const streams =
          target instanceof lib.PDFStream
            ? [target]
            : target instanceof lib.PDFDict
              ? target.values().map((value) => context.lookup(value))
              : [];
        for (const stream of streams) {
          if (!(stream instanceof lib.PDFStream)) continue;
          const inner = context.lookup(stream.dict.get(N.Resources));
          imagesIn(inner instanceof lib.PDFDict ? inner : null, shown, new Set());
        }
      }
      for (const ref of shown) {
        const found = candidate(ref);
        if (measureSizes) found.sizes.push(pageBound());
        painted.add(ref);
      }
    }
    pages.push([...painted]);
  }

  const maskUses = new Map<PDFRef, number>();
  for (const { ref } of candidates.values()) {
    const stream = context.lookup(ref);
    if (!(stream instanceof lib.PDFStream)) continue;
    for (const key of [N.SMask, N.Mask]) {
      const mask = stream.dict.get(key);
      if (mask instanceof lib.PDFRef) maskUses.set(mask, (maskUses.get(mask) ?? 0) + 1);
    }
  }
  // A mask the pages also paint on its own is used twice: shrinking it to fit
  // one image would blur it where it is painted.
  for (const [mask, uses] of maskUses) {
    if (candidates.has(mask)) maskUses.set(mask, uses + 1);
  }
  return { candidates, maskUses, pages };
}

/**
 * The pixel size an image needs to keep `dpi` at the largest size it is
 * painted at. Unchanged when it is never seen painted, or when the reduction
 * would be too small to be worth a resample.
 */
export function targetSize(width: number, height: number, sizes: Size[], dpi: number): Size {
  if (sizes.length === 0) return { width, height };
  const drawnWidth = sizes.reduce((most, size) => Math.max(most, size.width), 0);
  const drawnHeight = sizes.reduce((most, size) => Math.max(most, size.height), 0);
  const factor = Math.min(
    1,
    Math.max(((drawnWidth / 72) * dpi) / width, ((drawnHeight / 72) * dpi) / height),
  );
  if (!(factor < WORTH_RESAMPLING)) return { width, height };
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
  };
}

type Plan = {
  stream: PDFRawStream;
  width: number;
  height: number;
  channels: 1 | 3;
  source: 'jpeg' | 'flate' | 'raw';
  predictor: PredictorParams;
  smask: PDFRef | null;
};

/** Whether an image can be re-encoded without changing how it looks, and how to read it. */
export function classifyImage(
  lib: PdfLib,
  context: PDFContext,
  ref: PDFRef,
  maskUses: Map<PDFRef, number>,
  maxDecodePixels: number,
): Plan | SkipReason {
  const N = names(lib);
  const stream = context.lookup(ref);
  if (!(stream instanceof lib.PDFRawStream)) return 'encoding';
  const { dict } = stream;
  const imageMask = context.lookup(dict.get(N.ImageMask));
  if (maskUses.has(ref) || (imageMask instanceof lib.PDFBool && imageMask.asBoolean())) {
    return 'mask';
  }
  if (dict.has(N.Mask)) return 'masking';
  if (dict.has(N.Decode)) return 'decode-array';

  const width = numberOf(lib, context, dict.get(N.Width));
  const height = numberOf(lib, context, dict.get(N.Height));
  if (
    width === null ||
    height === null ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1
  ) {
    return 'unreadable';
  }

  const space = context.lookup(dict.get(N.ColorSpace));
  let channels: 1 | 3 | null = null;
  if (space === N.DeviceRGB) channels = 3;
  else if (space === N.DeviceGray) channels = 1;
  else if (space instanceof lib.PDFArray && space.size() === 2) {
    const profile = context.lookup(space.get(1));
    if (context.lookup(space.get(0)) === N.ICCBased && profile instanceof lib.PDFStream) {
      const components = numberOf(lib, context, profile.dict.get(N.N));
      if (components === 1 || components === 3) channels = components;
    }
  }
  if (channels === null) return 'colour-space';

  const filter = singleFilter(lib, context, dict, N);
  if (!filter) return 'encoding';
  let source: Plan['source'];
  if (filter.filter === 'none') source = 'raw';
  else if (filter.filter === N.FlateDecode) source = 'flate';
  else if (filter.filter === N.DCTDecode) source = 'jpeg';
  else return 'encoding';

  // JPEG data carries its own precision; for the rest it is declared.
  const bits = numberOf(lib, context, dict.get(N.BitsPerComponent));
  if (source !== 'jpeg' && bits !== 8) return 'bit-depth';
  if (source === 'jpeg' && bits !== null && bits !== 8) return 'bit-depth';

  const smaskValue = dict.get(N.SMask);
  let smask: PDFRef | null = null;
  if (smaskValue !== undefined) {
    const mask = context.lookup(smaskValue);
    if (!(smaskValue instanceof lib.PDFRef) || !(mask instanceof lib.PDFStream)) return 'masking';
    if (mask.dict.has(N.Matte)) return 'masking';
    smask = smaskValue;
  }

  const predictor: PredictorParams = {
    predictor: 1,
    colors: channels,
    bitsPerComponent: 8,
    columns: width,
  };
  if (source === 'flate' && filter.params) {
    const p = filter.params;
    const read = (key: PDFObject | undefined, fallback: number) =>
      numberOf(lib, context, key) ?? fallback;
    predictor.predictor = read(p.get(N.Predictor), 1);
    const colors = read(p.get(N.Colors), 1);
    const bpc = read(p.get(N.BitsPerComponent), 8);
    const columns = read(p.get(N.Columns), 1);
    if (predictor.predictor !== 1 && (colors !== channels || bpc !== 8 || columns !== width)) {
      return 'encoding';
    }
  }
  if (source === 'jpeg') {
    if (filter.params?.has(N.ColorTransform)) return 'unusual-jpeg';
    const info = readJpegInfo(stream.contents);
    if (
      !info ||
      !info.common ||
      info.precision !== 8 ||
      info.width !== width ||
      info.height !== height ||
      info.components !== channels ||
      info.orientation > 1
    ) {
      return 'unusual-jpeg';
    }
  }
  if (width * height > maxDecodePixels) return 'too-large';
  return { stream, width, height, channels, source, predictor, smask };
}

/** The image's pixels, or null if its data does not hold what its dictionary says. */
async function decodePlan(fflate: Fflate, plan: Plan, codec: ImageCodec): Promise<Raster | null> {
  const { stream, width, height, channels } = plan;
  if (plan.source === 'jpeg') {
    const rgba = await codec.decodeJpeg(stream.contents);
    if (rgba.width !== width || rgba.height !== height) return null;
    return fromRgba(rgba.data, width, height, channels);
  }
  const size = width * height * channels;
  let data: Uint8Array | null = stream.contents;
  if (plan.source === 'flate') {
    data = inflateCapped(fflate, stream.contents, encodedLength(plan.predictor, height));
    if (!data) return null;
    data = undoPredictor(data, plan.predictor, height);
  }
  if (!data || data.length < size) return null;
  return { width, height, channels, data: data.subarray(0, size) };
}

/** A copy of an image dictionary describing new data: everything else is kept. */
function rewrittenDict(
  lib: PdfLib,
  context: PDFContext,
  dict: PDFDict,
  changes: [string, PDFObject | undefined][],
): PDFDict {
  const N = names(lib);
  const next = context.obj({});
  const dropped = new Set([N.Filter, N.DecodeParms, N.Length, N.DL]);
  for (const [key, value] of dict.entries()) if (!dropped.has(key)) next.set(key, value);
  for (const [key, value] of changes) {
    if (value === undefined) next.delete(lib.PDFName.of(key));
    else next.set(lib.PDFName.of(key), value);
  }
  return next;
}

/**
 * Shrinks a soft mask to the new size of its image, stored with Flate, when
 * that is safe and smaller. A soft mask may differ in size from its image, so
 * a mask that cannot be shrunk is simply kept. Returns the bytes saved.
 */
async function shrinkMask(
  lib: PdfLib,
  fflate: Fflate,
  context: PDFContext,
  ref: PDFRef,
  from: Size,
  to: Size,
  uses: number,
): Promise<number> {
  if (uses !== 1) return 0;
  const N = names(lib);
  const stream = context.lookup(ref);
  if (!(stream instanceof lib.PDFRawStream)) return 0;
  const { dict } = stream;
  if (
    context.lookup(dict.get(N.ColorSpace)) !== N.DeviceGray ||
    numberOf(lib, context, dict.get(N.BitsPerComponent)) !== 8 ||
    numberOf(lib, context, dict.get(N.Width)) !== from.width ||
    numberOf(lib, context, dict.get(N.Height)) !== from.height ||
    dict.has(N.Decode) ||
    dict.has(N.Matte)
  ) {
    return 0;
  }
  const filter = singleFilter(lib, context, dict, N);
  if (!filter || (filter.filter !== 'none' && filter.filter !== N.FlateDecode)) return 0;
  const predictor: PredictorParams = {
    predictor: 1,
    colors: 1,
    bitsPerComponent: 8,
    columns: from.width,
  };
  if (filter.filter === N.FlateDecode && filter.params) {
    predictor.predictor = numberOf(lib, context, filter.params.get(N.Predictor)) ?? 1;
    const colors = numberOf(lib, context, filter.params.get(N.Colors)) ?? 1;
    const columns = numberOf(lib, context, filter.params.get(N.Columns)) ?? 1;
    const bpc = numberOf(lib, context, filter.params.get(N.BitsPerComponent)) ?? 8;
    if (predictor.predictor !== 1 && (colors !== 1 || columns !== from.width || bpc !== 8))
      return 0;
  }
  let data: Uint8Array | null = stream.contents;
  if (filter.filter === N.FlateDecode) {
    data = inflateCapped(fflate, stream.contents, encodedLength(predictor, from.height));
    data = data && undoPredictor(data, predictor, from.height);
  }
  if (!data || data.length < from.width * from.height) return 0;
  const small = downscale(
    {
      width: from.width,
      height: from.height,
      channels: 1,
      data: data.subarray(0, from.width * from.height),
    },
    to.width,
    to.height,
  );
  const packed = fflate.zlibSync(Uint8Array.from(small.data), { level: 9 });
  if (packed.length >= stream.contents.length) return 0;
  const next = rewrittenDict(lib, context, dict, [
    ['Width', lib.PDFNumber.of(to.width)],
    ['Height', lib.PDFNumber.of(to.height)],
    ['Filter', N.FlateDecode],
  ]);
  context.assign(ref, lib.PDFRawStream.of(next, packed));
  return stream.contents.length - packed.length;
}

export type ImageOutcome =
  | { status: 'recompressed'; saved: number; downscaled: boolean }
  | { status: 'skipped'; reason: SkipReason };

/** Re-encodes one image in place, under its own reference, if that makes it smaller. */
export async function recompressImage(
  lib: PdfLib,
  fflate: Fflate,
  context: PDFContext,
  found: Candidate,
  maskUses: Map<PDFRef, number>,
  settings: ImageSettings,
): Promise<ImageOutcome> {
  const plan = classifyImage(lib, context, found.ref, maskUses, settings.maxDecodePixels);
  if (typeof plan === 'string') return { status: 'skipped', reason: plan };
  const target = targetSize(plan.width, plan.height, found.sizes, settings.dpi);
  if (target.width * target.height > settings.maxEncodePixels) {
    return { status: 'skipped', reason: 'too-large' };
  }

  let encoded: Uint8Array;
  try {
    const pixels = await decodePlan(fflate, plan, settings.codec);
    if (!pixels) return { status: 'skipped', reason: 'unreadable' };
    const scaled = downscale(pixels, target.width, target.height, { linearLight: true });
    encoded = await settings.codec.encodeJpeg(
      { width: scaled.width, height: scaled.height, data: toRgba(scaled) },
      settings.quality,
    );
  } catch {
    return { status: 'skipped', reason: 'unreadable' };
  }
  const info = readJpegInfo(encoded);
  if (!info || info.width !== target.width || info.height !== target.height) {
    return { status: 'skipped', reason: 'unreadable' };
  }
  if (encoded.length >= plan.stream.contents.length) {
    return { status: 'skipped', reason: 'not-smaller' };
  }
  // Canvases encode three components; a gray image then needs an RGB colour space.
  let space: PDFObject | undefined;
  if (info.components === plan.channels) space = undefined;
  else if (info.components === 3 && plan.channels === 1) space = lib.PDFName.of('DeviceRGB');
  else return { status: 'skipped', reason: 'unreadable' };

  const N = names(lib);
  const changes: [string, PDFObject | undefined][] = [
    ['Width', lib.PDFNumber.of(target.width)],
    ['Height', lib.PDFNumber.of(target.height)],
    ['BitsPerComponent', lib.PDFNumber.of(8)],
    ['Filter', N.DCTDecode],
  ];
  if (space) changes.push(['ColorSpace', space]);
  const next = rewrittenDict(lib, context, plan.stream.dict, changes);
  let saved = plan.stream.contents.length - encoded.length;
  context.assign(found.ref, lib.PDFRawStream.of(next, encoded));

  const downscaled = target.width !== plan.width || target.height !== plan.height;
  if (downscaled && plan.smask) {
    saved += await shrinkMask(
      lib,
      fflate,
      context,
      plan.smask,
      { width: plan.width, height: plan.height },
      target,
      maskUses.get(plan.smask) ?? 0,
    );
  }
  return { status: 'recompressed', saved, downscaled };
}
