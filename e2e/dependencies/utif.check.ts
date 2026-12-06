// TIFF: encode a 2 x 1 image, decode it back to RGBA.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  header: [0x4d, 0x4d, 0x00, 0x2a],
  size: [2, 1],
  pixels: [255, 0, 0, 255, 0, 0, 255, 255],
};

export default async function check() {
  const { default: UTIF } = await import('utif');
  const tiff = UTIF.encodeImage(new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]), 2, 1);
  const [ifd] = UTIF.decode(tiff);
  if (!ifd) throw new Error('no image in the TIFF');
  UTIF.decodeImage(tiff, ifd);
  return {
    // Big-endian ("MM"), then the TIFF magic number 42.
    header: [...new Uint8Array(tiff, 0, 4)],
    size: [ifd.width, ifd.height],
    pixels: [...UTIF.toRGBA8(ifd)],
  };
}
