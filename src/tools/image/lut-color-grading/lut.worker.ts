import type { Pixels } from '@/engines/pixel-effects';
import { exposeWorker, transfer } from '@/lib/worker';
import { applyLut, lookLut, parseCube, type LookName, type Lut } from './logic';

function tablesOf(lut: Lut): ArrayBuffer[] {
  const buffers: ArrayBuffer[] = [];
  if (lut.table1d) buffers.push(lut.table1d.buffer as ArrayBuffer);
  if (lut.table3d) buffers.push(lut.table3d.buffer as ArrayBuffer);
  return buffers;
}

const api = {
  parse(text: string): Lut {
    const lut = parseCube(text);
    return transfer(lut, tablesOf(lut));
  },
  look(name: LookName): Lut {
    const lut = lookLut(name);
    return transfer(lut, tablesOf(lut));
  },
  apply(
    pixels: Pixels,
    lut: Lut,
    intensity: number,
    progress?: (fraction: number) => void,
  ): Pixels {
    const out = applyLut(pixels, lut, intensity, progress);
    return transfer(out, [out.data.buffer]);
  },
};

export type LutWorkerApi = typeof api;

exposeWorker(api);
