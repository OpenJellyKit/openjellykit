import { encodeWav } from '@/engines/audio-buffer';
import { exposeWorker, transfer } from '@/lib/worker';
import { renderPattern, type RenderRequest } from './logic';

const api = {
  wav(request: RenderRequest): { wav: Uint8Array; limited: boolean; seconds: number } {
    const render = renderPattern(request);
    const wav = encodeWav(render.channels, request.sampleRate, { bitDepth: '16' });
    return transfer(
      {
        wav,
        limited: render.limited,
        seconds: render.channels[0].length / request.sampleRate,
      },
      [wav.buffer as ArrayBuffer],
    );
  },
};

export type RenderWorkerApi = typeof api;
exposeWorker(api);
