import { beforeEach, expect, it, vi } from 'vitest';
import type * as ImageCanvas from '@/engines/image-canvas';
import type * as Files from '@/lib/files';

/*
 * The photo is drawn on a canvas before it is read. A phone (Safari above all) counts
 * a canvas's pixels against a small budget until it is collected, so twenty photos in
 * a row can exhaust it: each canvas must be freed as soon as its picture is encoded.
 */

const canvases: { width: number; height: number }[] = [];

vi.mock('@/lib/files', async (importOriginal) => ({
  ...(await importOriginal<typeof Files>()),
  renderScaled: vi.fn((_source: unknown, width: number, height: number) => {
    const canvas = { width, height };
    canvases.push(canvas);
    return canvas;
  }),
  canvasToBlob: vi.fn(async () => {
    if (failEncode) throw new Error('encode failed');
    return new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
  }),
}));

vi.mock('@/engines/image-canvas', async (importOriginal) => ({
  ...(await importOriginal<typeof ImageCanvas>()),
  decodeBitmap: vi.fn(async () => ({ width: 4000, height: 3000, close: vi.fn() })),
}));

vi.mock('@/lib/vendor/tesseract', () => ({
  createOcrWorker: vi.fn(async () => ({
    recognize: vi.fn(async () => ({ data: { text: 'TOTAL 1.00', confidence: 90 } })),
    terminate: vi.fn(async () => undefined),
  })),
}));

let failEncode = false;

beforeEach(() => {
  canvases.length = 0;
  failEncode = false;
});

const photo = () => new File([new Uint8Array([0])], 'r.jpg', { type: 'image/jpeg' });

it('frees the canvas the photo was drawn on once it is encoded', async () => {
  const { readReceipt } = await import('./ocr');
  const result = await readReceipt(photo(), new AbortController().signal, () => undefined);
  expect(result.text).toBe('TOTAL 1.00');
  expect(canvases).toHaveLength(1);
  expect(canvases[0]).toEqual({ width: 1, height: 1 });
});

it('frees the canvas when encoding fails too', async () => {
  failEncode = true;
  const { readReceipt } = await import('./ocr');
  await expect(
    readReceipt(photo(), new AbortController().signal, () => undefined),
  ).rejects.toThrow();
  expect(canvases[0]).toEqual({ width: 1, height: 1 });
});
