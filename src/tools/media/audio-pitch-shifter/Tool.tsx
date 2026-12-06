'use client';

import { processAudioFile, probeDuration } from '@/engines/audio-buffer';
import { formatDuration } from '@/lib/format';
import { FileConverterShell } from '@/shells';
import { outputName, plan, totalShift } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function AudioPitchShifter() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      describe={async (file) => {
        const seconds = await probeDuration(file);
        return seconds === undefined ? undefined : formatDuration(seconds);
      }}
      convert={async (file, options, { signal, progress }) => {
        const { ops, output } = plan(options);
        const { blob } = await processAudioFile(file, ops, output, {
          signal,
          onStage: (stage) => progress(null, stage === 'decoding' ? s.decoding : s.working),
        });
        return { name: outputName(file.name, totalShift(options)), blob };
      }}
    />
  );
}
