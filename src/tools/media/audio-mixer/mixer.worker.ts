import { exposeWorker, transfer } from '@/lib/worker';
import { renderMix, type MixOutput, type MixProgress, type MixTrack } from './logic';

const api = {
  mix(tracks: MixTrack[], output: MixOutput, onProgress?: MixProgress) {
    const result = renderMix(tracks, output, onProgress);
    return transfer(result, [result.wav.buffer as ArrayBuffer]);
  },
};

export type MixerWorkerApi = typeof api;
exposeWorker(api);
