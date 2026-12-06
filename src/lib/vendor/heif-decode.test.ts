import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  decodeWithLibheif,
  effectiveMaxPixels,
  HEIF_MAX_PIXELS,
  HeifDecodeError,
  LIBHEIF_VERSION,
  type HeifImage,
  type LibHeif,
} from './heif-decode';
import { expectedRgb, makeHeic, type FixtureImage, type YCbCr } from './heif.test-helpers';

/*
 * The real engine, the same two files the site serves from /vendor/heif/,
 * loaded by path the way the worker loads them by URL (the package is never
 * imported). The files are made in heif.test-helpers.ts, so every expected
 * pixel is known. A browser running the same is e2e/dependencies/heif.check.ts.
 */
const ENGINE = path.resolve(import.meta.dirname, '../../../node_modules/libheif-js/libheif-wasm');
const factory = createRequire(import.meta.url)(path.join(ENGINE, 'libheif.js')) as (options: {
  wasmBinary: Uint8Array;
}) => LibHeif;
const wasmBinary = readFileSync(path.join(ENGINE, 'libheif.wasm'));

let lib: LibHeif;
beforeEach(() => {
  // A fresh engine for each test, as each job gets a fresh worker.
  lib = factory({ wasmBinary });
});

// Four colours in four 16 x 16 quadrants: red, blue, green and light grey.
const RED: YCbCr = [81, 90, 240];
const BLUE: YCbCr = [41, 240, 110];
const GREEN: YCbCr = [145, 54, 34];
const GREY: YCbCr = [235, 128, 128];
const quadrants =
  (width: number, height: number): FixtureImage['pixel'] =>
  (x, y) =>
    x < width / 2 ? (y < height / 2 ? RED : GREEN) : y < height / 2 ? BLUE : GREY;

function pixel(image: HeifImage, x: number, y: number): number[] {
  const at = (y * image.width + x) * 4;
  return [...image.data.subarray(at, at + 4)];
}

/** How far a decoded pixel is from a colour: the sum over R, G and B. Rounding gives 0 to 3. */
function distance(rgba: number[], colour: YCbCr): number {
  const rgb = expectedRgb(colour);
  return rgb.reduce((sum, value, index) => sum + Math.abs(value - rgba[index]!), 0);
}

function decode(bytes: Uint8Array, options?: Parameters<typeof decodeWithLibheif>[2]) {
  return decodeWithLibheif(lib, bytes, options);
}

function failure(bytes: Uint8Array, options?: Parameters<typeof decodeWithLibheif>[2]) {
  try {
    decode(bytes, options);
  } catch (error) {
    if (error instanceof HeifDecodeError) return error;
    throw error;
  }
  throw new Error('expected a HeifDecodeError');
}

describe('libheif, from /vendor/heif/', () => {
  it('is the version this code was written for', () => {
    expect(lib.heif_get_version()).toBe(LIBHEIF_VERSION);
  });

  it('decodes every pixel of a HEIC file to the colour it was made with', () => {
    const [image, ...rest] = decode(
      makeHeic([{ width: 32, height: 32, pixel: quadrants(32, 32) }]),
    );
    expect(rest).toEqual([]);
    expect(image).toMatchObject({ width: 32, height: 32, primary: true, alpha: false });
    expect(image!.data).toBeInstanceOf(Uint8ClampedArray);
    expect(image!.data.length).toBe(32 * 32 * 4);
    for (let y = 0; y < 32; y += 1) {
      for (let x = 0; x < 32; x += 1) {
        const rgba = pixel(image!, x, y);
        expect(distance(rgba, quadrants(32, 32)(x, y)), `${x},${y}`).toBeLessThanOrEqual(3);
        expect(rgba[3]).toBe(255);
      }
    }
  });

  it('decodes a gradient exactly, the samples being stored as they are', () => {
    // 64 x 64 is sixteen blocks, as many as the fixture writer supports.
    const grey = (x: number, y: number): YCbCr => [(x * 4 + y * 3) & 255, 128, 128];
    const [image] = decode(makeHeic([{ width: 64, height: 64, pixel: grey }]));
    for (let y = 0; y < 64; y += 1) {
      for (let x = 0; x < 64; x += 1) {
        const value = grey(x, y)[0];
        expect(pixel(image!, x, y)).toEqual([value, value, value, 255]);
      }
    }
  });

  it('puts the primary image first, then the others in file order', () => {
    const black = (): YCbCr => [0, 128, 128];
    const white = (): YCbCr => [255, 128, 128];
    const file = makeHeic(
      [
        { width: 16, height: 16, pixel: black },
        { width: 32, height: 16, pixel: white },
        { width: 16, height: 32, pixel: black },
      ],
      1,
    );
    const images = decode(file);
    expect(images.map(({ width, height, primary }) => [width, height, primary])).toEqual([
      [32, 16, true],
      [16, 16, false],
      [16, 32, false],
    ]);
    expect(pixel(images[0]!, 5, 5)).toEqual([255, 255, 255, 255]);
    expect(decode(file, { primaryOnly: true }).map((image) => image.width)).toEqual([32]);
  });

  it('turns the image upright as the file says (irot)', () => {
    const file = makeHeic([{ width: 48, height: 32, pixel: quadrants(48, 32), rotation: 90 }]);
    const [image] = decode(file);
    // A quarter turn anticlockwise: the top right corner comes to the top left.
    expect([image!.width, image!.height]).toEqual([32, 48]);
    expect(distance(pixel(image!, 0, 0), BLUE)).toBeLessThanOrEqual(3);
    expect(distance(pixel(image!, 31, 0), GREY)).toBeLessThanOrEqual(3);
    expect(distance(pixel(image!, 0, 47), RED)).toBeLessThanOrEqual(3);
    expect(distance(pixel(image!, 31, 47), GREEN)).toBeLessThanOrEqual(3);
  });

  it('refuses more pixels than the ceiling, before decoding any', () => {
    const file = makeHeic([
      { width: 64, height: 64, pixel: quadrants(64, 64) },
      { width: 64, height: 64, pixel: quadrants(64, 64) },
    ]);
    const error = failure(file, { maxPixels: 64 * 64 * 2 - 1 });
    expect(error).toMatchObject({ kind: 'too-large', pixels: 8192 });
    // The primary alone fits.
    expect(decode(file, { primaryOnly: true, maxPixels: 64 * 64 })).toHaveLength(1);
    // The ceiling is a ceiling: a caller cannot raise or bypass it.
    expect(HEIF_MAX_PIXELS).toBe(8192 * 8192);
    expect(effectiveMaxPixels(undefined)).toBe(HEIF_MAX_PIXELS);
    expect(effectiveMaxPixels(Number.NaN)).toBe(HEIF_MAX_PIXELS);
    expect(effectiveMaxPixels(Number.POSITIVE_INFINITY)).toBe(HEIF_MAX_PIXELS);
    expect(effectiveMaxPixels(0)).toBe(HEIF_MAX_PIXELS);
    expect(effectiveMaxPixels(-100)).toBe(HEIF_MAX_PIXELS);
    expect(effectiveMaxPixels(HEIF_MAX_PIXELS * 2)).toBe(HEIF_MAX_PIXELS);
    expect(effectiveMaxPixels(1000)).toBe(1000);
  });

  it('says a file is not HEIF', () => {
    expect(failure(new TextEncoder().encode('just some text, not an image file at all')).kind).toBe(
      'not-heif',
    );
    expect(failure(new TextEncoder().encode('short')).kind).toBe('not-heif');
    expect(failure(new Uint8Array()).kind).toBe('not-heif');
    // An MP4 video has a file type box, but with no HEIF image brand in it.
    const video = Uint8Array.from(
      [0, 0, 0, 24, ...'ftypisom'].map((c) => (typeof c === 'string' ? c.charCodeAt(0) : c)),
    );
    expect(
      failure(
        Uint8Array.from(
          [...video, 0, 0, 2, 0, ...'isomiso2'].map((c) =>
            typeof c === 'string' ? c.charCodeAt(0) : c,
          ),
        ),
      ).kind,
    ).toBe('not-heif');
    expect(failure(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(60).fill(0)])).kind).toBe(
      'not-heif',
    );
  });

  it('says a file is damaged', () => {
    const file = makeHeic([{ width: 32, height: 32, pixel: quadrants(32, 32) }]);
    expect(failure(file.subarray(0, 60)).kind).toBe('damaged');
    expect(failure(file.subarray(0, file.length - 200)).kind).toBe('damaged');
    // The picture's length in the file made far larger than the file.
    const mdat = file.findIndex(
      (_, at) => String.fromCharCode(...file.subarray(at, at + 4)) === 'mdat',
    );
    const overlong = file.slice();
    overlong.set([0x7f, 0xff, 0xff, 0x00], mdat + 4);
    expect(failure(overlong).kind).toBe('damaged');
    // And the picture itself cut off after its header.
    const cut = file.slice();
    cut.set([0, 0, 0, 12], mdat + 4);
    expect(failure(cut).kind).toBe('damaged');
  });

  it('says it cannot decode a HEIF file in another coding (AV1)', () => {
    const file = makeHeic([{ width: 16, height: 16, pixel: quadrants(16, 16), coding: 'av01' }]);
    expect(failure(file).kind).toBe('unsupported');
  });

  it('can decode file after file', () => {
    for (const width of [16, 32, 48]) {
      const [image] = decode(makeHeic([{ width, height: 16, pixel: quadrants(width, 16) }]));
      expect(image!.width).toBe(width);
    }
  });
});
