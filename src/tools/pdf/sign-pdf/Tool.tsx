'use client';

import { lazy, Suspense, useState } from 'react';
import {
  Dropzone,
  EmptyState,
  ErrorNotice,
  ProgressBar,
  ToolLayout,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { s } from './strings';

/*
 * A custom layout: a signature made on one side, the pages of the document on
 * the other, and pictures placed on them by hand. No shell has a page to place
 * things on. The signing desk, the PDF reader and the ink engine load once a
 * PDF is chosen, so the page opens light.
 */

const Editor = lazy(() => import('./Editor'));

export default function SignPdf() {
  const { checkFile, warnFile } = useInputLimits();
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
        <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
      </ToolLayout>
    );
  }

  return (
    <ToolLayout>
      <Suspense fallback={<ProgressBar value={null} label={s.loadingEditor} />}>
        <Editor file={file} refusal={refusal} warning={warnFile(file)} onChooseFiles={take} />
      </Suspense>
    </ToolLayout>
  );
}
