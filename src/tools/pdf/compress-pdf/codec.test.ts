import { describe, expect, it, vi } from 'vitest';
import type * as Files from '@/lib/files';
import { ToolError } from '@/lib/errors';
import { canvasCodec } from './codec';

// What the canvas check does where fingerprinting protection replaces canvas pixels with noise
// (Firefox's resistFingerprinting, Tor Browser): firefox-desktop-x2.
vi.mock('@/lib/files', async (importOriginal) => {
  const actual = await importOriginal<typeof Files>();
  return {
    ...actual,
    assertCanvasTrustworthy: () => {
      throw new ToolError('altered');
    },
  };
});

describe('canvasCodec', () => {
  it('refuses to read or write pixels the browser is altering, so the image is kept as it was', async () => {
    await expect(canvasCodec.decodeJpeg(new Uint8Array([0xff, 0xd8, 0xff]))).rejects.toThrow(
      'altered',
    );
    await expect(
      canvasCodec.encodeJpeg({ width: 1, height: 1, data: new Uint8ClampedArray(4) }, 0.8),
    ).rejects.toThrow('altered');
  });
});
