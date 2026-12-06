import { encodeWav } from '@/engines/audio-buffer';
import { exposeWorker, transfer } from '@/lib/worker';
import { renderNoise, seededRandom, type ExportRequest } from './logic';

const api = {
  wav(request: ExportRequest): Uint8Array {
    const wav = encodeWav(renderNoise(request, seededRandom()), request.sampleRate, {
      bitDepth: '16',
    });
    return transfer(wav, [wav.buffer as ArrayBuffer]);
  },
};

export type NoiseWorkerApi = typeof api;
exposeWorker(api);
