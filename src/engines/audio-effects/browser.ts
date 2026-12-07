import type { AudioData, WavOutput } from '@/engines/audio-buffer';
import { throwIfAborted } from '@/lib/errors';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import type { EffectsWorkerApi } from './effects.worker';
import type { EffectChain } from './plan';
import { createEffectSession, type RenderedAudio } from './session';

const worker = createWorkerClient<EffectsWorkerApi>(
  () => new Worker(new URL('./effects.worker.ts', import.meta.url), { type: 'module' }),
);

/**
 * Runs a chain in this engine's worker and writes the WAV there. The input's
 * channels are handed over; with `returnSource` they come back in `source`.
 * Aborting the signal stops the worker (and loses what it held).
 */
export async function renderEffectsInWorker(
  audio: AudioData,
  chain: EffectChain,
  output: WavOutput,
  options: {
    returnSource: boolean;
    signal?: AbortSignal;
    onProgress?: (fraction: number) => void;
  },
): Promise<RenderedAudio & { source?: AudioData }> {
  const buffers = [...new Set(audio.channels.map((channel) => channel.buffer as ArrayBuffer))];
  const progress = options.onProgress;
  return worker.run(
    (api) =>
      api.render(
        transfer(audio, buffers),
        [...chain],
        output,
        options.returnSource,
        progress ? workerCallback(progress) : undefined,
      ),
    options.signal,
  );
}

/**
 * A session for a tool page: decodes with the browser (`decodeAudio`), renders
 * in the worker. Files longer than `maxSeconds` are refused after decoding.
 */
export function createBrowserEffectSession(maxSeconds: number) {
  return createEffectSession(
    {
      decode: async (file, signal) => {
        const { decodeAudio, probeDuration } = await import('@/engines/audio-buffer');
        throwIfAborted(signal);
        const expectedSeconds = await probeDuration(file);
        throwIfAborted(signal);
        return decodeAudio(file, { expectedSeconds, signal });
      },
      render: renderEffectsInWorker,
    },
    maxSeconds,
  );
}
