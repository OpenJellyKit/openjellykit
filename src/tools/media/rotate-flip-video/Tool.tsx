'use client';

import { FileConverterShell } from '@/shells';
import { describeFacts, outputName, progressLabel, requestFor } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RotateFlipVideo() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      zipName="rotated-videos.zip"
      describe={async (file) => {
        const { inspectVideo } = await import('@/engines/video-transcode');
        return describeFacts(await inspectVideo(file));
      }}
      convert={async (file, options, { signal, progress }) => {
        const request = requestFor(options);
        progress(null, s.reading);
        const { inspectVideo, prepareJob, runVideoJob } = await import('@/engines/video-transcode');
        const facts = await inspectVideo(file, { signal });
        progress(null, s.checking);
        const plan = await prepareJob(file, facts, request, { signal });
        const label = progressLabel(plan);
        progress(0, label);
        const blob = await runVideoJob(file, facts, plan, {
          signal,
          onProgress: (fraction) => progress(fraction, label),
        });
        return { name: outputName(file.name, options, plan.extension), blob };
      }}
    />
  );
}
