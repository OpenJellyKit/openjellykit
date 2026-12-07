'use client';

import { FileConverterShell } from '@/shells';
import { checkHasSound, describeFacts, MUTE_REQUEST, mutedName, progressLabel } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function MuteVideo() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      zipName="muted-videos.zip"
      describe={async (file) => {
        const { inspectVideo } = await import('@/engines/video-transcode');
        return describeFacts(await inspectVideo(file));
      }}
      convert={async (file, _options, { signal, progress }) => {
        progress(null, s.reading);
        const { inspectVideo, prepareJob, runVideoJob } = await import('@/engines/video-transcode');
        const facts = await inspectVideo(file, { signal });
        checkHasSound(facts);
        progress(null, s.checking);
        const plan = await prepareJob(file, facts, MUTE_REQUEST, { signal });
        const label = progressLabel(plan);
        progress(0, label);
        const blob = await runVideoJob(file, facts, plan, {
          signal,
          onProgress: (fraction) => progress(fraction, label),
        });
        return { name: mutedName(file.name, plan.extension), blob };
      }}
    />
  );
}
