// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const openPdfMock = vi.fn();

vi.mock('@/lib/vendor/pdfjs', () => ({
  openPdf: (...args: unknown[]) => openPdfMock(...args),
}));

import { rasterizePdf } from './render';

afterEach(() => {
  openPdfMock.mockReset();
  vi.restoreAllMocks();
});

describe('rasterizePdf cancellation and cleanup', () => {
  it('rejects immediately when signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      rasterizePdf(new Uint8Array([1, 2, 3]), {
        dpi: 72,
        encoding: { kind: 'jpeg', quality: 80 },
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(openPdfMock).not.toHaveBeenCalled();
  });

  it('cancels page.render(), cleans up page, releases canvas, and destroys pdf on abort', async () => {
    const controller = new AbortController();
    let rejectRender!: (reason: Error) => void;
    const cancel = vi.fn(() => {
      const err = new Error('Rendering cancelled');
      err.name = 'RenderingCancelledException';
      rejectRender(err);
    });
    const cleanup = vi.fn();
    const destroy = vi.fn(() => Promise.resolve());
    const canvases: HTMLCanvasElement[] = [];

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName === 'canvas') {
        const canvas = el as HTMLCanvasElement;
        vi.spyOn(canvas, 'getContext').mockReturnValue({
          fillStyle: '',
          fillRect: vi.fn(),
        } as unknown as CanvasRenderingContext2D);
        canvases.push(canvas);
      }
      return el;
    }) as typeof document.createElement);

    let renderStarted!: () => void;
    const renderStartedPromise = new Promise<void>((resolve) => {
      renderStarted = resolve;
    });

    openPdfMock.mockResolvedValue({
      numPages: 1,
      getPage: vi.fn().mockResolvedValue({
        getViewport: ({ scale }: { scale: number }) => ({
          width: 100 * scale,
          height: 200 * scale,
        }),
        render: vi.fn(() => {
          renderStarted();
          return {
            cancel,
            promise: new Promise<void>((_, reject) => {
              rejectRender = reject;
            }),
          };
        }),
        cleanup,
      }),
      loadingTask: { destroy },
    });

    const run = rasterizePdf(new Uint8Array([1, 2, 3]), {
      dpi: 72,
      encoding: { kind: 'jpeg', quality: 80 },
      signal: controller.signal,
    });

    await renderStartedPromise;
    expect(canvases).toHaveLength(1);
    expect(canvases[0]!.width).toBeGreaterThan(0);
    expect(canvases[0]!.height).toBeGreaterThan(0);

    controller.abort();

    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(canvases[0]!.width).toBe(0);
    expect(canvases[0]!.height).toBe(0);
  });
});
