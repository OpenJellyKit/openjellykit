import type { AudioData } from '@/engines/audio-buffer';
import { exposeWorker, transfer } from '@/lib/worker';
import { renderVocalRemoved, type RemoveOptions } from './logic';
import type { Options } from './options';

const api = {
  render(audio: AudioData, options: RemoveOptions, bitDepth: Options['bitDepth']): Uint8Array {
    const wav = renderVocalRemoved(audio, options, bitDepth);
    return transfer(wav, [wav.buffer as ArrayBuffer]);
  },
};

export type VocalWorkerApi = typeof api;
exposeWorker(api);
