import type { WavBitDepth } from '@/engines/audio-buffer';
import { exposeWorker, transfer } from '@/lib/worker';
import type { SynthSpec } from './synth';
import { synthToWav } from './wav';

const api = {
  wav(spec: SynthSpec, bitDepth: WavBitDepth): Uint8Array {
    const bytes = synthToWav(spec, { bitDepth });
    return transfer(bytes, [bytes.buffer as ArrayBuffer]);
  },
};

export type SynthWorkerApi = typeof api;
exposeWorker(api);
