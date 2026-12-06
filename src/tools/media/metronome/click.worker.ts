import { encodeWav } from '@/engines/audio-buffer';
import { exposeWorker, transfer } from '@/lib/worker';
import { renderClickTrack, type TrackRequest } from './logic';

const api = {
  wav(request: TrackRequest): Uint8Array {
    const wav = encodeWav([renderClickTrack(request)], request.sampleRate, { bitDepth: '16' });
    return transfer(wav, [wav.buffer as ArrayBuffer]);
  },
};

export type ClickWorkerApi = typeof api;
exposeWorker(api);
