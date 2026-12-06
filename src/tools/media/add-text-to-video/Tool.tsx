'use client';

import { lazy, Suspense, useState } from 'react';
import {
  Dropzone,
  ErrorNotice,
  ProgressBar,
  ToolLayout,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { s } from './strings';

/*
 * A custom layout: a list of captions, each a set of fields, and a preview of one frame with the
 * captions on show drawn from the very images the encoder is given. The editor and video engines
 * are loaded lazily once a video file is chosen so initial page load stays light.
 */

const Editor = lazy(() => import('./Editor'));

export default function AddTextToVideo() {
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [file, setFile] = useState<File | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);

  function take(files: File[]) {
    const next = files[0];
    if (!next) return;
    const tooLarge = checkFile(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    setFile(next);
  }

  if (!file) {
    return (
      <ToolLayout>
        <Dropzone
          accept={runtime?.files?.accept}
          multiple={false}
          onFiles={take}
          title={s.dropTitle}
          hint={s.dropHint}
        />
        {refusal ? <ErrorNotice error={refusal} /> : null}
      </ToolLayout>
    );
  }

  return (
    <ToolLayout>
      <Suspense fallback={<ProgressBar value={null} label={s.opening} />}>
        <Editor file={file} refusal={refusal} onChooseFiles={take} />
      </Suspense>
    </ToolLayout>
  );
}
