import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';

const decodeImage = vi.fn();
vi.mock('./render', () => ({ decodeImage }));

const { decodeBitmap } = await import('./index');

afterEach(() => decodeImage.mockReset());

describe('decodeBitmap', () => {
  it('decodes with no pixel ceiling of its own, accepting a reduced decode, and hands back the bitmap', async () => {
    const bitmap = { width: 48, height: 32, close: vi.fn() };
    decodeImage.mockResolvedValue({ bitmap, width: 48, height: 32, close: bitmap.close });
    const controller = new AbortController();
    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/heic' });

    await expect(decodeBitmap(blob, { signal: controller.signal })).resolves.toBe(bitmap);
    expect(decodeImage).toHaveBeenCalledWith(blob, {
      signal: controller.signal,
      maxPixels: Number.POSITIVE_INFINITY,
      allowReduced: true,
    });
    expect(bitmap.close).not.toHaveBeenCalled();
  });

  it('passes the decoder’s errors through unchanged', async () => {
    const damaged = new ToolError(
      'This HEIC file is damaged or incomplete, so it cannot be opened.',
    );
    decodeImage.mockRejectedValue(damaged);
    await expect(decodeBitmap(new Blob([]))).rejects.toBe(damaged);
  });
});
