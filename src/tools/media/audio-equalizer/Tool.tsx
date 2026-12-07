'use client';

import type { WorkerClient } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { EqWorkerApi } from './eq.worker';
import { fields } from './options';
import { s } from './strings';

let workerClient: WorkerClient<EqWorkerApi> | null = null;

async function getWorker() {
  const workerLib = await import('@/lib/worker');
  workerClient ??= workerLib.createWorkerClient<EqWorkerApi>(
    () => new Worker(new URL('./eq.worker.ts', import.meta.url), { type: 'module' }),
  );
  return { worker: workerClient, transfer: workerLib.transfer };
}

export default function AudioEqualizer() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      zipName="equalized-audio.zip"
      describe={async (file) => {
        const [{ probeDuration }, { formatDuration }] = await Promise.all([
          import('@/engines/audio-buffer'),
          import('@/lib/format'),
        ]);
        const seconds = await probeDuration(file);
        return seconds === undefined ? undefined : formatDuration(seconds);
      }}
      convert={async (file, options, { signal, progress }) => {
        const [
          { decodeAudio, probeDuration },
          { bytesToBlob },
          { bandsFor, outputName },
          { worker, transfer },
        ] = await Promise.all([
          import('@/engines/audio-buffer'),
          import('@/lib/files'),
          import('./logic'),
          getWorker(),
        ]);
        // Checked before decoding, so a flat setting is refused at once.
        const bands = bandsFor(options);
        progress(null, s.decoding);
        const expectedSeconds = await probeDuration(file);
        signal.throwIfAborted();
        const audio = await decodeAudio(file, { expectedSeconds, signal });
        progress(null, s.working);
        const buffers = audio.channels.map((channel) => channel.buffer as ArrayBuffer);
        const wav = await worker.run(
          (api) => api.render(transfer(audio, buffers), bands, options.headroom, options.bitDepth),
          signal,
        );
        return { name: outputName(file.name), blob: bytesToBlob(wav, 'audio/wav') };
      }}
    />
  );
}
