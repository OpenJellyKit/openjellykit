// libheif through its helper, as a tool will call it: the site's own worker
// loads /vendor/heif/libheif.js and libheif.wasm by URL. HEIC files are made
// in the page from known pixels (src/lib/vendor/heif.test-helpers.ts), so
// every decoded pixel can be checked; the result is drawn on a canvas and read
// back. A file that is not HEIF, one in a coding the build cannot decode and a
// damaged one are refused in words; a cancelled job stops; jobs started
// together all finish.
export const runsIn = ['browser'] as const;

export const expected = {
  images: [
    { width: 32, height: 48, primary: true },
    { width: 32, height: 16, primary: false },
  ],
  primaryPixelsRight: true,
  rotatedCornersRight: true,
  drawnOnCanvas: true,
  primaryOnly: 1,
  notHeif: 'This file is not a HEIF or HEIC image.',
  unsupported: 'This HEIF file uses a kind of image this decoder cannot read.',
  damaged: 'This HEIF image could not be read.',
  cancelled: 'AbortError',
  together: [16, 32, 48],
};

export default async function check() {
  const { decodeHeif } = await import('@/lib/vendor/heif');
  const { expectedRgb, makeHeic } = await import('@/lib/vendor/heif.test-helpers');
  type YCbCr = readonly [number, number, number];

  const RED: YCbCr = [81, 90, 240];
  const BLUE: YCbCr = [41, 240, 110];
  const GREEN: YCbCr = [145, 54, 34];
  const GREY: YCbCr = [235, 128, 128];
  const quadrants =
    (width: number, height: number) =>
    (x: number, y: number): YCbCr =>
      x < width / 2 ? (y < height / 2 ? RED : GREEN) : y < height / 2 ? BLUE : GREY;
  const near = (data: Uint8ClampedArray, at: number, colour: YCbCr) =>
    expectedRgb(colour).every((value, index) => Math.abs(value - data[at + index]!) <= 2);

  // The primary is the second item: a 48 x 32 picture turned a quarter anticlockwise.
  const file = makeHeic(
    [
      { width: 32, height: 16, pixel: () => [0, 128, 128] },
      { width: 48, height: 32, pixel: quadrants(48, 32), rotation: 90 },
    ],
    1,
  );
  const images = await decodeHeif(file);
  const primary = images[0]!;
  const at = (x: number, y: number) => (y * primary.width + x) * 4;
  // Every pixel of the primary, against the picture it was made from, turned.
  let primaryPixelsRight = true;
  for (let y = 0; y < primary.height; y += 1) {
    for (let x = 0; x < primary.width; x += 1) {
      const source = quadrants(48, 32)(47 - y, x);
      if (!near(primary.data, at(x, y), source) || primary.data[at(x, y) + 3] !== 255) {
        primaryPixelsRight = false;
      }
    }
  }
  const rotatedCornersRight =
    near(primary.data, at(0, 0), BLUE) &&
    near(primary.data, at(31, 0), GREY) &&
    near(primary.data, at(0, 47), RED) &&
    near(primary.data, at(31, 47), GREEN);

  const canvas = document.createElement('canvas');
  canvas.width = primary.width;
  canvas.height = primary.height;
  const context = canvas.getContext('2d')!;
  context.putImageData(new ImageData(primary.data, primary.width, primary.height), 0, 0);
  const drawn = context.getImageData(0, 0, 1, 1).data;
  const drawnOnCanvas = near(drawn, 0, BLUE);

  const primaryOnly = (await decodeHeif(file.buffer as ArrayBuffer, { primaryOnly: true })).length;

  const refusal = async (bytes: Uint8Array) =>
    decodeHeif(bytes).then(
      () => 'decoded',
      (error: unknown) => (error as Error).message,
    );
  const notHeif = await refusal(new TextEncoder().encode('a text file, not a photo at all'));
  const unsupported = await refusal(
    makeHeic([{ width: 16, height: 16, pixel: quadrants(16, 16), coding: 'av01' }]),
  );
  const damaged = await refusal(file.subarray(0, file.length - 400));

  const controller = new AbortController();
  const cancelledJob = decodeHeif(file, { signal: controller.signal });
  controller.abort();
  const cancelled = await cancelledJob.then(
    () => 'finished',
    (error: unknown) => (error as Error).name,
  );

  const together = await Promise.all(
    [16, 32, 48].map(async (width) => {
      const [image] = await decodeHeif(
        makeHeic([{ width, height: 16, pixel: quadrants(width, 16) }]),
      );
      return image!.width;
    }),
  );

  return {
    images: images.map(({ width, height, primary: isPrimary }) => ({
      width,
      height,
      primary: isPrimary,
    })),
    primaryPixelsRight,
    rotatedCornersRight,
    drawnOnCanvas,
    primaryOnly,
    notHeif,
    unsupported,
    damaged,
    cancelled,
    together,
  };
}
