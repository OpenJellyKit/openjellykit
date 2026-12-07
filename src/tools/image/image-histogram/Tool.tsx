'use client';

import { BarChart3 } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { FileHistogram } from '@/engines/image-tone';
import { isAbortError } from '@/lib/errors';
import {
  Dropzone,
  EmptyState,
  ErrorNotice,
  Notice,
  ProgressBar,
  ToolLayout,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type * as HistogramViewModule from './HistogramView';
import { s } from './strings';

let viewPromise: Promise<typeof HistogramViewModule> | null = null;
function loadView() {
  viewPromise ??= import('./HistogramView').catch((error) => {
    viewPromise = null;
    throw error;
  });
  return viewPromise;
}
function preloadView() {
  void loadView().catch(() => undefined);
}
const LazyHistogramView = lazy(loadView);

type State =
  | { status: 'empty' }
  | { status: 'reading' }
  | { status: 'done'; result: FileHistogram; name: string }
  | { status: 'failed'; error: unknown };

export default function ImageHistogram() {
  const runtime = useToolRuntime();
  const { checkFile, warnFile } = useInputLimits();
  const [state, setState] = useState<State>({ status: 'empty' });
  const [warning, setWarning] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  async function take(files: File[]) {
    const file = files[0];
    if (!file) return;
    controller.current?.abort();
    const refusal = checkFile(file);
    if (refusal) {
      setWarning(null);
      setState({ status: 'failed', error: refusal });
      return;
    }
    const abort = new AbortController();
    controller.current = abort;
    setWarning(warnFile(file));
    setState({ status: 'reading' });
    preloadView();
    try {
      const { fileHistogram } = await import('@/engines/image-tone');
      const result = await fileHistogram(file, abort.signal);
      if (!abort.signal.aborted) setState({ status: 'done', result, name: file.name });
    } catch (error) {
      if (!abort.signal.aborted && !isAbortError(error)) setState({ status: 'failed', error });
    }
  }

  function clear() {
    controller.current?.abort();
    setWarning(null);
    setState({ status: 'empty' });
  }

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept ?? []}
        multiple={false}
        onDragEnter={preloadView}
        onFiles={(files) => void take(files)}
        title={s.dropTitle}
        compact={state.status !== 'empty'}
      />
      {warning ? (
        <Notice tone="warn" role="status">
          {warning}
        </Notice>
      ) : null}
      {state.status === 'empty' ? (
        <EmptyState icon={<BarChart3 aria-hidden="true" />} title={s.emptyTitle}>
          {s.emptyText}
        </EmptyState>
      ) : null}
      {state.status === 'reading' ? <ProgressBar value={null} label={s.reading} /> : null}
      {state.status === 'failed' ? <ErrorNotice error={state.error} /> : null}
      {state.status === 'done' ? (
        <Suspense fallback={<ProgressBar value={null} label={s.reading} />}>
          <LazyHistogramView result={state.result} name={state.name} onClear={clear} />
        </Suspense>
      ) : null}
    </ToolLayout>
  );
}
