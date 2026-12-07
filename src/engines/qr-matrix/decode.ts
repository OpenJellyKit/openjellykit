/**
 * Finds and reads one QR code in RGBA pixels, light-on-dark codes included.
 * Returns null when there is none it can read. Loads the decoder on first use;
 * run it in a worker for photos, as it walks every pixel.
 */
export async function decodeQrPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<string | null> {
  if (width < 1 || height < 1 || data.length < width * height * 4) return null;
  const { default: jsQR } = await import('jsqr');
  const found = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' });
  return found ? found.data : null;
}
