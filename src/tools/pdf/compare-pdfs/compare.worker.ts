import { diffPixels } from '@/engines/image-diff';
import { exposeWorker, transfer } from '@/lib/worker';
import { compareTexts, deltaHistogram } from './logic';

/*
 * The loops over pixels and the search for matching lines run here, so drawing
 * the next page, scrolling and the Stop button never wait for them.
 */
const api = {
  /** How many pixels of a page pair differ by each amount. */
  histogram(a: Uint8ClampedArray, b: Uint8ClampedArray, width: number, height: number) {
    return deltaHistogram(a, b, width, height);
  },
  /** The difference map of a page pair at one tolerance, with its figures. */
  map(
    a: Uint8ClampedArray,
    b: Uint8ClampedArray,
    width: number,
    height: number,
    tolerance: number,
  ) {
    const result = diffPixels(a, b, width, height, { tolerance });
    return transfer(result, [result.map.buffer]);
  },
  compareTexts,
};

export type CompareWorkerApi = typeof api;
exposeWorker(api);
