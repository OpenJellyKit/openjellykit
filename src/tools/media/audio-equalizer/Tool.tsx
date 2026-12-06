'use client';

import { decodeAudio, probeDuration } from '@/engines/audio-buffer';
import { bytesToBlob } from '@/lib/files';
import { formatDuration } from '@/lib/format';
import { createWorkerClient, transfer } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { EqWorkerApi } from './eq.worker';
import { bandsFor, outputName } from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<EqWorkerApi>(
  () => new Worker(new URL('./eq.worker.ts', import.meta.url), { type: 'module' }),
);

export default function AudioEqualizer() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      zipName="equalized-audio.zip"
      describe={async (file) => {
        const seconds = await probeDuration(file);
        return seconds === undefined ? undefined : formatDuration(seconds);
      }}
      convert={async (file, options, { signal, progress }) => {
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
