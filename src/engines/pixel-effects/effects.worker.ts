import { exposeWorker, transfer } from '@/lib/worker';
import { applyEffect, type Effect } from './effects';
import { halftone, halftoneSvg, type HalftoneOptions } from './halftone';
import type { Pixels, Progress } from './pixels';

const api = {
  apply(pixels: Pixels, effect: Effect, progress?: Progress): Pixels {
    const out = applyEffect(pixels, effect, progress);
    return transfer(out, [out.data.buffer]);
  },
  halftone(pixels: Pixels, options: HalftoneOptions, progress?: Progress) {
    const result = halftone(pixels, options, progress);
    return transfer(result, [result.dots.buffer]);
  },
  halftoneSvg(
    pixels: Pixels,
    options: HalftoneOptions,
    colors: { ink: string; paper: string | null },
    progress?: Progress,
  ): string {
    return halftoneSvg(halftone(pixels, options, progress), colors);
  },
};

export type EffectsWorkerApi = typeof api;

exposeWorker(api);
