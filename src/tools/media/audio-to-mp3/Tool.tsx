'use client';

import { FileConverterShell } from '@/shells';
import { fields } from './options';
import { s } from './strings';

export default function AudioToMp3() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      zipName="mp3-files.zip"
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
          { outputName, planMp3, prepareAudio },
        ] = await Promise.all([
          import('@/engines/audio-buffer'),
          import('@/lib/files'),
          import('./logic'),
        ]);
        const plan = planMp3(options);
        progress(null, s.decoding);
        const expectedSeconds = await probeDuration(file);
        signal.throwIfAborted();
        const decoded = await decodeAudio(file, {
          sampleRate: plan.sampleRate,
          expectedSeconds,
          signal,
        });
        signal.throwIfAborted();
        if (plan.sampleRate !== undefined && decoded.sampleRate !== plan.sampleRate) {
          progress(null, s.resampling);
        }
        const prepared = prepareAudio(decoded, plan);
        signal.throwIfAborted();

        const { encodeMp3 } = await import('@/lib/vendor/mp3');
        progress(0, s.encoding);
        const mp3 = await encodeMp3({
          channels: prepared.channels,
          sampleRate: prepared.sampleRate,
          ...(plan.quality !== undefined
            ? { quality: plan.quality }
            : { bitrateKbps: plan.bitrateKbps }),
          signal,
          onProgress: (fraction) => progress(fraction, s.encoding),
        });
        return {
          name: outputName(file.name),
          blob: bytesToBlob(mp3, 'audio/mpeg'),
        };
      }}
    />
  );
}
