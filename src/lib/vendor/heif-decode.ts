/**
 * Decodes a HEIF or HEIC file with libheif, served from /vendor/heif/ as its
 * own unmodified files (libheif.js and libheif.wasm). This is the site's own
 * code, written against the interface that libheif's Emscripten build exports;
 * it has no DOM in it, so the worker runs it, and so do the tests in Node.
 *
 * The site never imports the npm package: that would put libheif inside the
 * site's own bundles.
 */

/** The most pixels one job decodes, all of a file's images together: 8192 x 8192. */
export const HEIF_MAX_PIXELS = 8192 * 8192;

type Enum = { value: number };
type HeifError = { code: Enum; subcode: Enum; message: string };
type Opaque = { readonly __opaque: unique symbol };
type Channel = {
  id: Enum;
  stride: number;
  width: number;
  height: number;
  data: Uint8Array;
};
type DecodedImage = { image: Opaque; channels: Channel[] };

/** The part of libheif's Emscripten interface this file uses. */
export type LibHeif = {
  heif_get_version(): string;
  heif_context_alloc(): Opaque;
  heif_context_free(context: Opaque): void;
  heif_context_read_from_memory(context: Opaque, data: Uint8Array): HeifError;
  heif_js_context_get_list_of_top_level_image_IDs(context: Opaque): number[];
  heif_js_context_get_image_handle(context: Opaque, id: number): Opaque | HeifError;
  heif_image_handle_get_width(handle: Opaque): number;
  heif_image_handle_get_height(handle: Opaque): number;
  heif_image_handle_is_primary_image(handle: Opaque): number;
  heif_image_handle_has_alpha_channel(handle: Opaque): number;
  heif_image_handle_release(handle: Opaque): void;
  heif_js_decode_image2(handle: Opaque, colorspace: Enum, chroma: Enum): DecodedImage | HeifError;
  heif_image_release(image: Opaque): void;
  heif_colorspace: { heif_colorspace_RGB: Enum };
  heif_chroma: { heif_chroma_interleaved_RGBA: Enum };
  heif_channel: { heif_channel_interleaved: Enum };
};

/** The libheif version this code was written for: the one served. */
export const LIBHEIF_VERSION = '1.23.5';

export type HeifImage = {
  width: number;
  height: number;
  /** RGBA, 4 bytes a pixel, rows top to bottom: what `new ImageData(data, width)` takes. */
  data: Uint8ClampedArray<ArrayBuffer>;
  /** True for the file's primary image, which comes first. */
  primary: boolean;
  /** Whether the image has an alpha channel; without one every alpha byte is 255. */
  alpha: boolean;
};

export type HeifFailure =
  'not-heif' | 'damaged' | 'unsupported' | 'empty' | 'too-large' | 'memory' | 'start';

export class HeifDecodeError extends Error {
  constructor(
    readonly kind: HeifFailure,
    message: string,
    /** For 'too-large': the pixels the file holds. */
    readonly pixels = 0,
  ) {
    super(message);
    this.name = 'HeifDecodeError';
  }
}

// libheif's heif_error_code and heif_suberror_code values (libheif/api/libheif/heif_error.h).
const OK = 0;
const UNSUPPORTED_FILETYPE = 3;
const UNSUPPORTED_FEATURE = 4;
const MEMORY_ALLOCATION = 6;
const PLUGIN_LOADING = 11;
const NO_FTYP_BOX = 102;
const SECURITY_LIMIT_EXCEEDED = 1000;

function isError(value: unknown): value is HeifError {
  return typeof value === 'object' && value !== null && 'code' in value;
}

function failureOf(error: HeifError): HeifDecodeError {
  const code = error.code.value;
  const sub = error.subcode?.value ?? 0;
  const kind: HeifFailure =
    code === UNSUPPORTED_FILETYPE || sub === NO_FTYP_BOX
      ? 'not-heif'
      : code === UNSUPPORTED_FEATURE || code === PLUGIN_LOADING
        ? 'unsupported'
        : code === MEMORY_ALLOCATION
          ? 'memory'
          : sub === SECURITY_LIMIT_EXCEEDED
            ? 'too-large'
            : 'damaged';
  return new HeifDecodeError(kind, error.message);
}

/**
 * The brands of HEIF image files (ISO/IEC 23008-12 and the formats built on
 * it, AVIF among them): one must be in the file type box. An MP4 or MOV video
 * has a file type box too, without any of these.
 */
const IMAGE_BRANDS = new Set([
  'mif1',
  'mif2',
  'mif3',
  'msf1',
  'miaf',
  'heic',
  'heix',
  'heim',
  'heis',
  'hevc',
  'hevx',
  'hevm',
  'hevs',
  'avif',
  'avis',
  'avio',
]);

/** True when `bytes` starts with a file type box that names a HEIF image brand. */
export function isHeifImageFile(bytes: Uint8Array): boolean {
  if (bytes.length < 16) return false;
  const text = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (text(4) !== 'ftyp') return false;
  const size = Math.min(
    bytes.length,
    ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0,
  );
  // The major brand, then (after the minor version) the compatible brands.
  for (let at = 8; at + 4 <= size; at += at === 8 ? 8 : 4) {
    if (IMAGE_BRANDS.has(text(at))) return true;
  }
  return false;
}

export type DecodeOptions = {
  /** Decode the primary image only. */
  primaryOnly?: boolean;
  /** At most this many pixels in all; HEIF_MAX_PIXELS unless lower. */
  maxPixels?: number;
};

/**
 * Effective pixel ceiling for one decode: clamps positive finite values to
 * HEIF_MAX_PIXELS, and falls back to HEIF_MAX_PIXELS for missing, NaN, or
 * non-positive values so the ceiling can never be bypassed.
 */
export function effectiveMaxPixels(maxPixels: number | undefined): number {
  return maxPixels !== undefined && Number.isFinite(maxPixels) && maxPixels > 0
    ? Math.min(maxPixels, HEIF_MAX_PIXELS)
    : HEIF_MAX_PIXELS;
}

/**
 * Every top-level image in the file, the primary first, the others in the
 * order the file lists them; thumbnails, depth and alpha planes are not
 * top-level and are left out. libheif applies the file's rotation, mirroring
 * and crop (`irot`, `imir`, `clap`), so the pixels are upright as the file
 * means them to be shown. Throws HeifDecodeError.
 */
export function decodeWithLibheif(
  lib: LibHeif,
  bytes: Uint8Array,
  options: DecodeOptions = {},
): HeifImage[] {
  const limit = effectiveMaxPixels(options.maxPixels);
  if (!isHeifImageFile(bytes)) throw new HeifDecodeError('not-heif', '');
  const context = lib.heif_context_alloc();
  const handles: { handle: Opaque; primary: boolean }[] = [];
  try {
    const read = lib.heif_context_read_from_memory(context, bytes);
    if (read.code.value !== OK) throw failureOf(read);

    for (const id of lib.heif_js_context_get_list_of_top_level_image_IDs(context)) {
      const handle = lib.heif_js_context_get_image_handle(context, id);
      if (isError(handle)) throw failureOf(handle);
      handles.push({ handle, primary: lib.heif_image_handle_is_primary_image(handle) !== 0 });
    }
    // The primary first; the rest keep the file's order (sort is stable).
    handles.sort((a, b) => Number(b.primary) - Number(a.primary));
    const wanted = options.primaryOnly ? handles.slice(0, 1) : handles;
    if (wanted.length === 0) throw new HeifDecodeError('empty', '');

    const pixels = wanted.reduce(
      (sum, { handle }) =>
        sum + lib.heif_image_handle_get_width(handle) * lib.heif_image_handle_get_height(handle),
      0,
    );
    if (pixels > limit) {
      throw new HeifDecodeError('too-large', '', pixels);
    }

    return wanted.map(({ handle, primary }) => {
      const decoded = lib.heif_js_decode_image2(
        handle,
        lib.heif_colorspace.heif_colorspace_RGB,
        lib.heif_chroma.heif_chroma_interleaved_RGBA,
      );
      if (isError(decoded)) throw failureOf(decoded);
      try {
        const plane = decoded.channels.find(
          (channel) => channel.id.value === lib.heif_channel.heif_channel_interleaved.value,
        );
        if (!plane) throw new HeifDecodeError('unsupported', '');
        const { width, height, stride } = plane;
        // Copied out of the engine's memory row by row: its rows may be padded.
        const data = new Uint8ClampedArray(width * height * 4);
        const row = width * 4;
        for (let y = 0; y < height; y += 1) {
          data.set(plane.data.subarray(y * stride, y * stride + row), y * row);
        }
        return {
          width,
          height,
          data,
          primary,
          alpha: lib.heif_image_handle_has_alpha_channel(handle) !== 0,
        };
      } finally {
        lib.heif_image_release(decoded.image);
      }
    });
  } catch (error) {
    if (error instanceof HeifDecodeError) throw error;
    // The engine aborts on what it cannot survive: running out of memory, or
    // a file damaged in a way its checks did not catch.
    const reason = error instanceof Error ? error.message : String(error);
    const memory =
      error instanceof RangeError || /\bOOM\b|out of memory|enlarge memory/i.test(reason);
    throw new HeifDecodeError(memory ? 'memory' : 'damaged', reason);
  } finally {
    // After an abort the engine refuses every call; the worker is ended anyway.
    try {
      for (const { handle } of handles) lib.heif_image_handle_release(handle);
      lib.heif_context_free(context);
    } catch {
      // Nothing more to give back.
    }
  }
}
