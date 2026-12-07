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

const Editor = lazy(() => import('./Editor'));

export default function VideoVolumeBooster() {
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
    <Suspense
      fallback={
        <ToolLayout>
          <ProgressBar value={null} label={s.opening} />
        </ToolLayout>
      }
    >
      <Editor initialFile={file} />
    </Suspense>
  );
}
