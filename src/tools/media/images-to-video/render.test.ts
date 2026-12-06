// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as VideoRender from '@/engines/video-render';
import { defaultValues } from '@/lib/fields';
import { fields, type Options } from './options';

const decodeBitmapMock = vi.fn();
const renderVideoMock = vi.fn();

vi.mock('@/engines/image-canvas', () => ({
  decodeBitmap: (...args: unknown[]) => decodeBitmapMock(...args),
}));

vi.mock('@/engines/video-render', async (importOriginal) => {
  const actual = await importOriginal<typeof VideoRender>();
  return {
    ...actual,
    fitSoundtrack: vi.fn(),
    renderVideo: (...args: unknown[]) => renderVideoMock(...args),
  };
});

import { makeSlideshow } from './render';

const base: Options = defaultValues(fields);
const file = () => new File([new Uint8Array(4)], 'slide.jpg', { type: 'image/jpeg' });
const fakeFrame = () =>
  ({
    globalAlpha: 1,
    fillStyle: '',
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  }) as unknown as CanvasRenderingContext2D;

beforeEach(() => {
  decodeBitmapMock.mockReset();
  renderVideoMock.mockReset();
});

describe('makeSlideshow cancellation', () => {
  it('forwards the AbortSignal to decodeBitmap and preserves AbortError', async () => {
    const controller = new AbortController();
    const abortError = new DOMException('Aborted', 'AbortError');
    decodeBitmapMock.mockImplementation(async (_blob: Blob, opts?: { signal?: AbortSignal }) => {
      expect(opts?.signal).toBe(controller.signal);
      controller.abort(abortError);
      throw abortError;
    });
    renderVideoMock.mockImplementation(
      async (opts: { draw: (ctx: CanvasRenderingContext2D, time: number) => Promise<void> }) => {
        await opts.draw(fakeFrame(), 0);
        return { blob: new Blob(), extension: 'mp4', mime: 'video/mp4', method: 'encode' };
      },
    );

    await expect(
      makeSlideshow([file()], null, base, {
        signal: controller.signal,
        onStage: vi.fn(),
        onProgress: vi.fn(),
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(decodeBitmapMock).toHaveBeenCalledTimes(1);
    expect(decodeBitmapMock).toHaveBeenCalledWith(expect.any(File), { signal: controller.signal });
  });

  it('closes any decoded ImageBitmap immediately if aborted before drawing', async () => {
    const controller = new AbortController();
    const close = vi.fn();
    decodeBitmapMock.mockImplementation(async () => {
      controller.abort(new DOMException('Aborted', 'AbortError'));
      return { width: 100, height: 100, close } as unknown as ImageBitmap;
    });
    renderVideoMock.mockImplementation(
      async (opts: { draw: (ctx: CanvasRenderingContext2D, time: number) => Promise<void> }) => {
        await opts.draw(fakeFrame(), 0);
        return { blob: new Blob(), extension: 'mp4', mime: 'video/mp4', method: 'encode' };
      },
    );

    await expect(
      makeSlideshow([file()], null, base, {
        signal: controller.signal,
        onStage: vi.fn(),
        onProgress: vi.fn(),
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('does not call decodeBitmap when already aborted before drawCard runs', async () => {
    const controller = new AbortController();
    controller.abort(new DOMException('Aborted', 'AbortError'));
    renderVideoMock.mockImplementation(
      async (opts: { draw: (ctx: CanvasRenderingContext2D, time: number) => Promise<void> }) => {
        await opts.draw(fakeFrame(), 0);
        return { blob: new Blob(), extension: 'mp4', mime: 'video/mp4', method: 'encode' };
      },
    );

    await expect(
      makeSlideshow([file()], null, base, {
        signal: controller.signal,
        onStage: vi.fn(),
        onProgress: vi.fn(),
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(decodeBitmapMock).not.toHaveBeenCalled();
  });
});
