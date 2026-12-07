'use client';

import { lazy, Suspense, useState } from 'react';
import {
  Button,
  Dropzone,
  ErrorNotice,
  ProgressBar,
  ToolLayout,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { s } from './strings';

const Editor = lazy(() => import('./Editor'));

export default function GifResizerOptimizer() {
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [file, setFile] = useState<File | null>(null);
  const [opening, setOpening] = useState(false);
  const [refusal, setRefusal] = useState<unknown>(null);

  function take(files: File[]) {
    const next = files[0];
    if (!next) return;
    const tooLarge = checkFile(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    setFile(next);
  }

  async function trySample() {
    setOpening(true);
    setRefusal(null);
    try {
      const { sampleGif } = await import('./sample');
      take([await sampleGif()]);
    } catch (error) {
      setRefusal(error);
    } finally {
      setOpening(false);
    }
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
          paste
        />
        <div>
          <Button size="sm" variant="ghost" onClick={() => void trySample()} disabled={opening}>
            {s.trySample}
          </Button>
        </div>
        {opening ? <ProgressBar value={null} label={s.opening} /> : null}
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
