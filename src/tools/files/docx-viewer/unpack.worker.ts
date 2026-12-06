import { exposeWorker, transfer } from '@/lib/worker';
import { unpackDocx } from './logic';

const api = {
  async unpack(bytes: Uint8Array, name: string, onProgress: (fraction: number) => void) {
    const result = await unpackDocx(bytes, name, onProgress);
    return transfer(result, [result.bytes.buffer as ArrayBuffer]);
  },
};

export type UnpackWorkerApi = typeof api;
exposeWorker(api);
