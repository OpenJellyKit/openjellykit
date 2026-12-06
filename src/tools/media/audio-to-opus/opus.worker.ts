import type { AudioData as Pcm } from '@/engines/audio-buffer';
import { exposeWorker, transfer } from '@/lib/worker';
import { encodeOpus, type EncodeResult, type Report } from './encode';
import type { EncodeSettings } from './logic';

const api = {
  async encode(audio: Pcm, settings: EncodeSettings, report: Report): Promise<EncodeResult> {
    const result = await encodeOpus(audio, settings, report);
    return transfer(result, [result.bytes.buffer as ArrayBuffer]);
  },
};

export type OpusWorkerApi = typeof api;
exposeWorker(api);
