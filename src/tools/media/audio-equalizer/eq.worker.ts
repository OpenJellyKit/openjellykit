import type { AudioData, WavBitDepth } from '@/engines/audio-buffer';
import type { FilterBand } from '@/engines/audio-filters';
import { exposeWorker, transfer } from '@/lib/worker';
import { renderEqualized } from './logic';

const api = {
  render(
    audio: AudioData,
    bands: FilterBand[],
    headroom: boolean,
    bitDepth: WavBitDepth,
  ): Uint8Array {
    const wav = renderEqualized(audio, bands, headroom, bitDepth);
    return transfer(wav, [wav.buffer as ArrayBuffer]);
  },
};

export type EqWorkerApi = typeof api;
exposeWorker(api);
