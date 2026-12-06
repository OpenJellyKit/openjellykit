/**
 * A plain `ImageBitmap` for callers that size and scale the picture themselves.
 *
 * It is `decodeImage` with no pixel ceiling of its own and a reduced decode accepted, so it takes
 * whatever `createImageBitmap(blob, { imageOrientation: 'from-image' })` would, and also opens
 * HEIC/HEIF where the browser cannot (through the HEIF engine), failing with a `ToolError` that names
 * the problem. The decoder loads on first use, so importing this costs a page nothing until then.
 * Close the result when done.
 */
export async function decodeBitmap(
  blob: Blob,
  options: { signal?: AbortSignal } = {},
): Promise<ImageBitmap> {
  const { decodeImage } = await import('./render');
  const image = await decodeImage(blob, {
    signal: options.signal,
    maxPixels: Number.POSITIVE_INFINITY,
    allowReduced: true,
  });
  return image.bitmap;
}
