'use client';

import { Sparkles } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { ToolError } from '@/lib/errors';
import {
  Button,
  Dropzone,
  EmptyState,
  ErrorNotice,
  ProgressBar,
  Spinner,
  ToolLayout,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { s } from './strings';

/*
 * A custom layout: the pages of a document, and things written and drawn on
 * them by hand. No shell has a page to work on. The editor, the PDF reader and
 * the worker that writes the file load once a PDF is chosen, so the page opens
 * light.
 */

const Editor = lazy(() => import('./Editor'));

export default function PdfEditor() {
  const { checkFile, warnFile } = useInputLimits();
  const runtime = useToolRuntime();
  // Each file gets a number, so a new one starts a new editor with nothing of the last one in it.
  const [chosen, setChosen] = useState<{ file: File; turn: number } | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [making, setMaking] = useState(false);

  function take(files: File[]) {
    const next = files[0];
    if (!next) return;
    const tooLarge = checkFile(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    setChosen((before) => ({ file: next, turn: (before?.turn ?? 0) + 1 }));
  }

  async function trySample() {
    setMaking(true);
    try {
      const { sampleFile } = await import('./sample');
      take([await sampleFile()]);
    } catch (cause) {
      setRefusal(new ToolError(s.sampleFailed, { cause }));
    } finally {
      setMaking(false);
    }
  }

  if (!chosen) {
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
        <EmptyState
          title={s.emptyTitle}
          actions={
            <Button
              icon={making ? <Spinner /> : <Sparkles aria-hidden="true" />}
              disabled={making}
              onClick={() => void trySample()}
            >
              {s.trySample}
            </Button>
          }
        >
          {s.emptyText}
        </EmptyState>
      </ToolLayout>
    );
  }

  return (
    <ToolLayout>
      <Suspense fallback={<ProgressBar value={null} label={s.loadingEditor} />}>
        <Editor
          key={chosen.turn}
          file={chosen.file}
          refusal={refusal}
          warning={warnFile(chosen.file)}
          onChooseFiles={take}
        />
      </Suspense>
    </ToolLayout>
  );
}
