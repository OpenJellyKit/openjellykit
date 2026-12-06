'use client';

import { FilePlus2, HardDriveDownload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import {
  Button,
  DownloadButton,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import {
  MAX_MEMORY_BYTES,
  WARN_MEMORY_BYTES,
  contentSource,
  fileName,
  mimeFor,
  patternBytes,
  sizeInBytes,
  type ChunkSource,
} from './logic';
import { fields } from './options';
import { s } from './strings';
import { buildBlob, canSaveToDisk, saveToDisk } from './write';

type Result =
  { kind: 'blob'; name: string; blob: Blob } | { kind: 'saved'; name: string; size: number };

type Plan = { size: number; name: string; source: () => ChunkSource; type: string };

export default function DummyFileGenerator() {
  const { values, set } = useFieldValues(fields);
  // Tools render on the client only, so the browser can be asked during the first render.
  const [disk] = useState(canSaveToDisk);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<unknown>(null);
  const job = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => job.current?.abort();
  }, []);

  const plan = useMemo((): { plan: Plan } | { error: unknown } => {
    try {
      const size = sizeInBytes(values.amount, values.unit);
      const pattern = values.fill === 'text' ? patternBytes(values.pattern) : null;
      return {
        plan: {
          size,
          name: fileName(values.name, values.amount, values.unit, values.fill),
          source: () => contentSource(size, values.fill, pattern),
          type: mimeFor(values.fill),
        },
      };
    } catch (caught) {
      return { error: caught };
    }
  }, [values]);

  const ready = 'plan' in plan ? plan.plan : null;
  const tooLargeForMemory = ready !== null && ready.size > MAX_MEMORY_BYTES;
  const busy = progress !== null;

  async function run(mode: 'blob' | 'disk') {
    if (!ready) return;
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    setError(null);
    setResult(null);
    const report = (done: number, total: number) => setProgress({ done, total });
    try {
      if (mode === 'disk') {
        // The save dialog must open straight from the click, before any other await.
        const saved = await saveToDisk(ready.source(), ready.name, controller.signal, (d, t) => {
          report(d, t);
        });
        if (saved) setResult({ kind: 'saved', name: ready.name, size: ready.size });
      } else {
        report(0, ready.size);
        const blob = await buildBlob(ready.source(), ready.type, controller.signal, report);
        setResult({ kind: 'blob', name: ready.name, blob });
      }
    } catch (caught) {
      if (!isAbortError(caught)) setError(caught);
    } finally {
      if (job.current === controller) {
        job.current = null;
        setProgress(null);
      }
    }
  }

  return (
    <ToolLayout>
      <div className="grid gap-5 lg:grid-cols-2">
        <Pane title={s.optionsTitle}>
          <div className="flex flex-col gap-4">
            <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
            {ready ? (
              <p className="font-mono text-sm text-ink-soft tabular" aria-live="polite">
                {s.exactSize(formatNumber(ready.size, 0))}
              </p>
            ) : (
              <ErrorNotice error={'error' in plan ? plan.error : null} />
            )}
            {ready && tooLargeForMemory ? (
              <Notice tone={disk ? 'info' : 'danger'}>
                {disk ? s.needsDiskChromium : s.needsDisk}
              </Notice>
            ) : ready && ready.size > WARN_MEMORY_BYTES ? (
              <Notice tone="warn">{s.memoryWarning}</Notice>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                icon={<FilePlus2 aria-hidden="true" />}
                disabled={!ready || busy || tooLargeForMemory}
                onClick={() => void run('blob')}
              >
                {s.create}
              </Button>
              {disk ? (
                <Button
                  icon={<HardDriveDownload aria-hidden="true" />}
                  disabled={!ready || busy}
                  onClick={() => void run('disk')}
                >
                  {s.saveToDisk}
                </Button>
              ) : null}
            </div>
            {disk ? <p className="text-sm text-ink-soft">{s.saveToDiskHint}</p> : null}
          </div>
        </Pane>

        <Pane title={s.resultTitle}>
          <div className="flex flex-col gap-4" aria-live="polite">
            {progress ? (
              <div className="flex flex-col gap-3">
                <ProgressBar
                  value={progress.total > 0 ? progress.done / progress.total : null}
                  label={s.working(formatBytes(progress.done), formatBytes(progress.total))}
                />
                <p className="text-sm text-ink-soft tabular">
                  {s.working(formatBytes(progress.done), formatBytes(progress.total))}
                </p>
                <div>
                  <Button onClick={() => job.current?.abort()}>{s.cancel}</Button>
                </div>
              </div>
            ) : error ? (
              <ErrorNotice error={error} />
            ) : result?.kind === 'blob' ? (
              <Notice
                tone="ok"
                role="status"
                actions={
                  <DownloadButton
                    filename={result.name}
                    content={result.blob}
                    label={s.download}
                    variant="primary"
                    size="md"
                  />
                }
              >
                {s.created(result.name, formatBytes(result.blob.size))}
              </Notice>
            ) : result?.kind === 'saved' ? (
              <Notice tone="ok" role="status">
                {s.saved(result.name, formatBytes(result.size))}
              </Notice>
            ) : (
              <EmptyState title={s.emptyTitle}>{s.emptyHint}</EmptyState>
            )}
          </div>
        </Pane>
      </div>
    </ToolLayout>
  );
}
