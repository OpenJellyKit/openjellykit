import { describe, expect, it, vi } from 'vitest';
import type * as Engine from '@/engines/image-canvas';
import type * as Files from '@/lib/files';
import { ToolError } from '@/lib/errors';
import type { PipelineOptions } from './logic';
import { processImage } from './process';

// Chrome on Android opens an 8160 × 6120 photo at 5100 × 3825 and says nothing (android-chrome-01).
const decoded = vi.hoisted(() => ({ width: 5100, height: 3825 }));

vi.mock('@/engines/image-canvas', async (importOriginal) => {
  const actual = await importOriginal<typeof Engine>();
  return {
    ...actual,
    decodeImage: vi.fn(async () => ({
      ...decoded,
      bitmap: { ...decoded, close: () => undefined },
      format: 'jpeg',
      animated: false,
      reducedFrom: { width: 8160, height: 6120 },
      close: () => undefined,
    })),
  };
});

vi.mock('@/lib/files', async (importOriginal) => {
  const actual = await importOriginal<typeof Files>();
  // The pre-engine decode: what the browser handed back, taken as the picture's size.
  return { ...actual, decodeImage: vi.fn(async () => ({ ...decoded, close: () => undefined })) };
});

const keepSize: PipelineOptions = {
  resize: 'none',
  width: 0,
  height: 0,
  longest: 0,
  percent: 100,
  upscale: false,
  format: 'jpeg',
  quality: 82,
};

describe('processImage', () => {
  it('refuses to save a photo this device opened smaller as if it were the original', async () => {
    const result = processImage(new File([new Uint8Array(4)], 'big.jpg'), keepSize);
    await expect(result).rejects.toBeInstanceOf(ToolError);
    await expect(result).rejects.toThrow(/8,160 × 6,120 pixel picture only at 5,100 × 3,825/);
  });
});
