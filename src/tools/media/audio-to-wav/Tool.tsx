'use client';

import { FileConverterShell } from '@/shells';
import { fields } from './options';
import { s } from './strings';

export default function AudioToWav() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      zipName="wav-files.zip"
      describe={async (file) => {
        const [{ probeDuration }, { formatDuration }] = await Promise.all([
          import('@/engines/audio-buffer'),
          import('@/lib/format'),
        ]);
        const seconds = await probeDuration(file);
        return seconds === undefined ? undefined : formatDuration(seconds);
      }}
      convert={async (file, options, { signal, progress }) => {
        const [{ processAudioFile }, { outputName, plan }] = await Promise.all([
          import('@/engines/audio-buffer'),
          import('./logic'),
        ]);
        const { ops, output } = plan(options);
        const { blob } = await processAudioFile(file, ops, output, {
          signal,
          onStage: (stage) => progress(null, stage === 'decoding' ? s.decoding : s.writing),
        });
        return { name: outputName(file.name), blob };
      }}
    />
  );
}
