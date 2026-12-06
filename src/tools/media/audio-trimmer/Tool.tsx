'use client';

import { decodeAudio, probeDuration, renderInWorker } from '@/engines/audio-buffer';
import { bytesToBlob } from '@/lib/files';
import { formatDuration } from '@/lib/format';
import { FileConverterShell } from '@/shells';
import { planTrim } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function AudioTrimmer() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.trimAudio}
      dropTitle={s.dropAnAudioFileHere}
      describe={async (file) => {
        const duration = await probeDuration(file);
        return duration === undefined ? undefined : formatDuration(duration);
      }}
      convert={async (file, options, { signal, progress }) => {
        const duration = await probeDuration(file);
        const plan = planTrim(file.name, options, duration);
        progress(null, s.decoding);
        const audio = await decodeAudio(file, { expectedSeconds: duration, signal });
        progress(null, s.trimming);
        const { wav } = await renderInWorker(audio, plan.ops, plan.output, signal);
        return { name: plan.downloadName, blob: bytesToBlob(wav, 'audio/wav') };
      }}
    />
  );
}
