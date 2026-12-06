// PNG: lossless RGBA round trip, an indexed (palette) image, 16-bit depth and
// text chunks, all of which a canvas cannot write.
export const runsIn = ['browser', 'node'] as const;

const RGBA = [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 0];

export const expected = {
  signature: true,
  rgba: { width: 2, height: 2, channels: 4, depth: 8, data: RGBA, text: { Software: 'test' } },
  indexed: {
    channels: 1,
    palette: [
      [255, 0, 0],
      [0, 0, 255],
    ],
    rgb: [255, 0, 0, 0, 0, 255],
  },
  deep: { depth: 16, data: [0, 65535] },
  notPng: true,
};

export default async function check() {
  const { convertIndexedToRgb, decode, encode, hasPngSignature } = await import('fast-png');
  const png = encode({
    width: 2,
    height: 2,
    data: new Uint8Array(RGBA),
    channels: 4,
    text: { Software: 'test' },
  });
  const rgba = decode(png);
  const indexed = decode(
    encode({
      width: 2,
      height: 1,
      data: new Uint8Array([0, 1]),
      depth: 8,
      channels: 1,
      palette: [
        [255, 0, 0],
        [0, 0, 255],
      ],
    }),
  );
  const deep = decode(
    encode({ width: 2, height: 1, data: new Uint16Array([0, 65535]), depth: 16, channels: 1 }),
  );
  let notPng = false;
  try {
    decode(new Uint8Array([1, 2, 3, 4]));
  } catch {
    notPng = true;
  }
  return {
    signature: hasPngSignature(png),
    rgba: { ...rgba, data: [...rgba.data] },
    indexed: {
      channels: indexed.channels,
      palette: indexed.palette,
      rgb: [...convertIndexedToRgb(indexed)],
    },
    deep: { depth: deep.depth, data: [...deep.data] },
    notPng,
  };
}
