'use client';

import { FileConverterShell } from '@/shells';
import { fields } from './options';
import { s } from './strings';

export default function AudioJoiner() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      describe={async (file) => {
        const [{ probeDuration }, { formatDuration }] = await Promise.all([
          import('@/engines/audio-buffer'),
          import('@/lib/format'),
        ]);
        const seconds = await probeDuration(file);
        return seconds === undefined ? undefined : formatDuration(seconds);
      }}
      combine={async (files, options, { signal, progress }) => {
        const [{ joinAudioFiles }, { OUTPUT_NAME, plan }] = await Promise.all([
          import('@/engines/audio-buffer'),
          import('./logic'),
        ]);
        const { transition, output } = plan(options);
        const { blob } = await joinAudioFiles(files, transition, output, {
          signal,
          onFile: (index, count) => progress(index / count, s.decodingFile(index + 1, count)),
          onStage: (stage) => {
            if (stage === 'processing') progress(null, s.working);
          },
        });
        return { name: OUTPUT_NAME, blob };
      }}
    />
  );
}
