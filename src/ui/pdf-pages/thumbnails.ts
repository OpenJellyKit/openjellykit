/**
 * Draws page thumbnails as their cells come into view, and lets go of them
 * when they are far away.
 *
 * Two observers watch every cell. Near the screen, a cell is queued to be
 * drawn; leaving that band before its turn takes it out of the queue, and
 * leaving it mid-drawing stops pdf.js. Far from the screen, a drawn cell gives
 * its canvas back, at the start of the next frame. A ledger holds the total
 * under a ceiling in between.
 *
 * Nothing here goes through React: a thousand cells change state as they
 * scroll past, and none of that needs a render. The cell says what it shows
 * with `data-thumb` ("ready" or "failed"), and its paper takes its shape from
 * the `--aspect` custom property, set from the page's size before a pixel is
 * drawn, so nothing moves when the picture arrives.
 */
import { code } from '@/lib/strings';
import type { PDFDocumentProxy } from '@/lib/vendor/pdfjs';
import { createRenderQueue, type RenderJob } from './render-queue';
import { canvasBytes, createLedger, memoryCeiling, thumbnailSize } from './thumbnail-budget';

export type PageSize = { width: number; height: number };

export type Thumbnails = {
  /** Starts looking after a cell. It must contain a `canvas` and a `[data-page-box]`. */
  watch(cell: HTMLElement, page: { source: string; pageIndex: number }): void;
  unwatch(cell: HTMLElement): void;
  /** Draws everything again: the cells changed size, or the screen its density. */
  refresh(): void;
  /** The size in points of a page that has been looked at, as it is displayed. */
  sizeOf(source: string, pageIndex: number): PageSize | undefined;
  destroy(): void;
};

type Watched = { source: string; pageIndex: number; canvas: HTMLCanvasElement | null };

/** How long a cell stays near the screen before its thumbnail is started. */
const SETTLE_MS = 70;
/** How long after the last scroll the screen counts as still. */
const SCROLL_REST_MS = 160;

/** How much of one frame may go into emptying canvases that were let go of. */
const EMPTY_BUDGET_MS = 3;

const NEAR = code`75% 0px`;
const FAR = code`350% 0px`;

function isCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === 'RenderingCancelledException';
}

export function createThumbnails(options: {
  reader: (source: string) => PDFDocumentProxy | undefined;
  /** Called once per cell whose page could not be drawn. */
  onFailure?: (cell: HTMLElement) => void;
}): Thumbnails {
  const cells = new Map<HTMLElement, Watched>();
  const near = new Set<HTMLElement>();
  const sizes = new Map<string, PageSize>();
  const coarse =
    typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true;
  const ledger = createLedger<HTMLElement>(memoryCeiling(coarse));

  // Canvases that were let go of and still have their pixels. A canvas gives its memory back
  // when it has none, but taking them away is a change to what the compositor is showing, and
  // between frames the main thread may have to wait for the compositor to finish the frame it
  // is on. On a busy machine that wait was the longest pause in a scroll, and it was paid
  // inside an observer's callback. At the start of a frame nothing is in flight, so that is
  // when canvases are emptied, a few milliseconds' worth per frame.
  const spent = new Set<HTMLCanvasElement>();
  let emptying: number | undefined;

  function empty(canvas: HTMLCanvasElement): void {
    spent.delete(canvas);
    canvas.width = 0;
    canvas.height = 0;
  }

  function emptySpent(): void {
    emptying = undefined;
    const until = performance.now() + EMPTY_BUDGET_MS;
    for (const canvas of spent) {
      empty(canvas);
      if (performance.now() >= until) break;
    }
    if (spent.size > 0) emptying = requestAnimationFrame(emptySpent);
  }

  function release(cell: HTMLElement): void {
    const canvas = cells.get(cell)?.canvas;
    if (canvas && canvas.width > 0) {
      spent.add(canvas);
      emptying ??= requestAnimationFrame(emptySpent);
    }
    ledger.release(cell);
    if (cell.dataset.thumb === 'ready') delete cell.dataset.thumb;
  }

  function draw(cell: HTMLElement): RenderJob {
    const watched = cells.get(cell);
    let stopped = false;
    let stopRender: (() => void) | undefined;
    const work = async (): Promise<void> => {
      const pdf = watched ? options.reader(watched.source) : undefined;
      const canvas = watched?.canvas;
      if (!watched || !pdf || !canvas) return;
      const page = await pdf.getPage(watched.pageIndex + 1);
      try {
        if (stopped) return;
        const base = page.getViewport({ scale: 1 });
        sizes.set(`${watched.source}:${watched.pageIndex}`, {
          width: base.width,
          height: base.height,
        });
        cell.style.setProperty('--aspect', String(base.width / base.height));
        const box = cell.querySelector('[data-page-box]')?.getBoundingClientRect();
        // A turned page is as wide as the box is tall, so size for the longer side.
        const side = Math.max(box?.width ?? 0, box?.height ?? 0);
        const size = thumbnailSize(base, { width: side, height: side }, window.devicePixelRatio);
        // It is in use again: whatever it held goes when it is given its new size.
        spent.delete(canvas);
        canvas.width = size.width;
        canvas.height = size.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('This browser gave no canvas to draw on.');
        const task = page.render({
          canvas,
          canvasContext: context,
          viewport: page.getViewport({ scale: size.scale }),
        });
        stopRender = () => task.cancel();
        await task.promise;
        // Let go of while it was being drawn: it is on its way to being emptied, not ready.
        if (stopped || spent.has(canvas)) return;
        cell.dataset.thumb = 'ready';
        ledger.hold(cell, canvasBytes(size.width, size.height));
        for (const other of ledger.overflow((held) => near.has(held))) release(other);
      } finally {
        page.cleanup();
      }
    };
    const done = work().catch((error: unknown) => {
      if (stopped || isCancelled(error) || !cells.has(cell)) {
        release(cell);
        return;
      }
      release(cell);
      cell.dataset.thumb = 'failed';
      options.onFailure?.(cell);
    });
    return {
      done,
      cancel() {
        stopped = true;
        stopRender?.();
      },
    };
  }

  // pdf.js draws on the main thread, in slices of a frame's worth each. Two pages at once
  // fill a still screen soonest. While the screen moves, one at a time leaves room for the
  // scroll; and while it moves fast, none is started at all: those pages will be gone before
  // they are drawn, and starting on them is what makes a long document stutter.
  let scrolledAt = Number.NEGATIVE_INFINITY;
  let hurriedAt = Number.NEGATIVE_INFINITY;
  let lastY = typeof window === 'undefined' ? 0 : window.scrollY;
  let scrollEnd: number | undefined;
  const queue = createRenderQueue<HTMLElement>({
    concurrency: () => {
      const now = performance.now();
      if (now - hurriedAt < SCROLL_REST_MS) return 0;
      return now - scrolledAt < SCROLL_REST_MS ? 1 : 2;
    },
    start: draw,
  });
  const onScroll = (): void => {
    const now = performance.now();
    const moved = Math.abs(window.scrollY - lastY);
    // Faster than a screen and a half a second: nobody is looking at single pages.
    if (moved / Math.max(1, now - scrolledAt) > (window.innerHeight * 1.5) / 1000) hurriedAt = now;
    lastY = window.scrollY;
    scrolledAt = now;
    window.clearTimeout(scrollEnd);
    scrollEnd = window.setTimeout(() => queue.poke(), SCROLL_REST_MS + 20);
  };
  let listening = false;
  const listen = (on: boolean): void => {
    if (on === listening || typeof window === 'undefined') return;
    listening = on;
    if (on) window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    else window.removeEventListener('scroll', onScroll, { capture: true });
  };

  const supported = typeof IntersectionObserver === 'function';
  const nearObserver = supported
    ? new IntersectionObserver(
        (entries) => {
          const arriving: IntersectionObserverEntry[] = [];
          for (const entry of entries) {
            const cell = entry.target as HTMLElement;
            if (entry.isIntersecting) {
              near.add(cell);
              ledger.touch(cell);
              if (cell.dataset.thumb === undefined) arriving.push(entry);
            } else {
              near.delete(cell);
              if (queue.has(cell)) {
                queue.cancel(cell);
                release(cell);
              }
            }
          }
          // Reading order: what is higher on the screen is drawn first.
          arriving.sort(
            (a, b) =>
              a.boundingClientRect.top - b.boundingClientRect.top ||
              a.boundingClientRect.left - b.boundingClientRect.left,
          );
          const wanted = arriving.map((entry) => entry.target as HTMLElement);
          if (wanted.length === 0) return;
          // A cell has to stay near for a moment before it is drawn: during a fast scroll
          // most cells are gone again by then, and starting on them would only cost frames.
          window.setTimeout(() => {
            queue.request(
              wanted.filter(
                (cell) => near.has(cell) && cells.has(cell) && cell.dataset.thumb === undefined,
              ),
            );
          }, SETTLE_MS);
        },
        { rootMargin: NEAR },
      )
    : null;
  const farObserver = supported
    ? new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) release(entry.target as HTMLElement);
          }
        },
        { rootMargin: FAR },
      )
    : null;

  return {
    watch(cell, page) {
      cells.set(cell, { ...page, canvas: cell.querySelector('canvas') });
      const known = sizes.get(`${page.source}:${page.pageIndex}`);
      if (known) cell.style.setProperty('--aspect', String(known.width / known.height));
      listen(true);
      nearObserver?.observe(cell);
      farObserver?.observe(cell);
    },
    unwatch(cell) {
      nearObserver?.unobserve(cell);
      farObserver?.unobserve(cell);
      queue.cancel(cell);
      release(cell);
      near.delete(cell);
      cells.delete(cell);
    },
    refresh() {
      queue.clear();
      for (const cell of cells.keys()) {
        release(cell);
        delete cell.dataset.thumb;
        // Observing again reports where the cell is now, which queues what is near.
        nearObserver?.unobserve(cell);
        nearObserver?.observe(cell);
      }
    },
    sizeOf(source, pageIndex) {
      return sizes.get(`${source}:${pageIndex}`);
    },
    destroy() {
      listen(false);
      window.clearTimeout(scrollEnd);
      queue.clear();
      nearObserver?.disconnect();
      farObserver?.disconnect();
      for (const cell of cells.keys()) release(cell);
      // No frame may follow where this is called from: what is left is emptied now.
      if (emptying !== undefined) cancelAnimationFrame(emptying);
      emptying = undefined;
      for (const canvas of spent) empty(canvas);
      cells.clear();
      near.clear();
    },
  };
}
