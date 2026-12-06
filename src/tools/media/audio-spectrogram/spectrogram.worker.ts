import { exposeWorker, transfer } from '@/lib/worker';
import { analyse, type Analysis } from './logic';

const api = {
  analyse(audio: { sampleRate: number; channels: Float32Array[] }): Analysis {
    const result = analyse(audio);
    const buffers = Object.values(result.grids).map((grid) => grid.data.buffer as ArrayBuffer);
    return transfer(result, buffers);
  },
};

export type SpectrogramWorkerApi = typeof api;
exposeWorker(api);
