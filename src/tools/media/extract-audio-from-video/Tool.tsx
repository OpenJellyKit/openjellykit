'use client';

import { FileConverterShell } from '@/shells';
import { fields } from './options';
import { s } from './strings';

export default function ExtractAudioFromVideo() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      zipName="extracted-audio.zip"
      describe={async (file) => {
        const [{ probeDuration }, { formatDuration }] = await Promise.all([
          import('@/engines/audio-buffer'),
          import('@/lib/format'),
        ]);
        const seconds = await probeDuration(file);
        return seconds === undefined ? undefined : formatDuration(seconds);
      }}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.decoding);
        const [
          { applyOps, decodeAudio, downmixToStereo, probeDuration, processAudioFile },
          { throwIfAborted },
          { bytesToBlob },
          { planExtraction },
        ] = await Promise.all([
          import('@/engines/audio-buffer'),
          import('@/lib/errors'),
          import('@/lib/files'),
          import('./logic'),
        ]);
        const duration = await probeDuration(file);
        const plan = planExtraction(file.name, options, duration);
        throwIfAborted(signal);
        if (plan.kind === 'wav') {
          const { blob } = await processAudioFile(file, plan.ops, plan.output, {
            signal,
            onStage: (stage) => progress(null, stage === 'decoding' ? s.decoding : s.working),
          });
          return { name: plan.name, blob };
        }
        const decoded = await decodeAudio(file, { expectedSeconds: duration, signal });
        throwIfAborted(signal);
        progress(null, s.preparing);
        const { audio } = applyOps(decoded, plan.ops);
        const prepared = audio.channels.length > 2 ? downmixToStereo(audio) : audio;
        throwIfAborted(signal);
        const { encodeMp3 } = await import('@/lib/vendor/mp3');
        progress(0, s.encodingMp3);
        const mp3 = await encodeMp3({
          channels: prepared.channels,
          sampleRate: prepared.sampleRate,
          bitrateKbps: plan.bitrateKbps,
          signal,
          onProgress: (fraction) => progress(fraction, s.encodingMp3),
        });
        return { name: plan.name, blob: bytesToBlob(mp3, 'audio/mpeg') };
      }}
    />
  );
}
