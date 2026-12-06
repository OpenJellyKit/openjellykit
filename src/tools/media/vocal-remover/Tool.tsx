'use client';

import { decodeAudio, probeDuration } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { bytesToBlob } from '@/lib/files';
import { formatDuration } from '@/lib/format';
import { createWorkerClient, transfer } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import { outputName } from './logic';
import { fields } from './options';
import { s } from './strings';
import type { VocalWorkerApi } from './vocal.worker';

const worker = createWorkerClient<VocalWorkerApi>(
  () => new Worker(new URL('./vocal.worker.ts', import.meta.url), { type: 'module' }),
);

export default function VocalRemover() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      zipName="karaoke-tracks.zip"
      describe={async (file) => {
        const seconds = await probeDuration(file);
        return seconds === undefined ? undefined : formatDuration(seconds);
      }}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.decoding);
        const expectedSeconds = await probeDuration(file);
        signal.throwIfAborted();
        const audio = await decodeAudio(file, { expectedSeconds, signal });
        // Said here as well as in the worker, so the message is not delayed by a transfer.
        if (audio.channels.length < 2) throw new ToolError(s.oneChannel);
        progress(null, s.working);
        const { bitDepth, ...remove } = options;
        const buffers = audio.channels.map((channel) => channel.buffer as ArrayBuffer);
        const wav = await worker.run(
          (api) => api.render(transfer(audio, buffers), remove, bitDepth),
          signal,
        );
        return { name: outputName(file.name), blob: bytesToBlob(wav, 'audio/wav') };
      }}
    />
  );
}
