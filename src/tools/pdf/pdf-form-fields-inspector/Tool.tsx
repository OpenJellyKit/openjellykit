'use client';

import { useEffect, useRef, useState } from 'react';
import type { PdfForm } from '@/engines/pdf-form';
import { isAbortError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import {
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  Pane,
  ProgressBar,
  Readout,
  ToolLayout,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type { FormWorkerApi } from './form.worker';
import { exportBaseName, formCsv, formJson, formReadout } from './logic';
import { s } from './strings';

const worker = createWorkerClient<FormWorkerApi>(
  () => new Worker(new URL('./form.worker.ts', import.meta.url), { type: 'module' }),
);

type Loaded = { name: string; form: PdfForm };

export default function PdfFormFieldsInspector() {
  const runtime = useToolRuntime();
  const { checkFile } = useInputLimits();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      running.current?.abort();
      running.current = null;
    };
  }, []);

  async function open(files: File[]) {
    const file = files[0];
    if (!file) return;
    const refusal = checkFile(file);
    if (refusal) {
      setError(refusal);
      return;
    }
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setError(null);
    setLoaded(null);
    setBusy(true);
    try {
      const form = await worker.run((api) => api.read(file), controller.signal);
      if (controller.signal.aborted || !mounted.current) return;
      setLoaded({ name: file.name, form });
    } catch (thrown) {
      if (!controller.signal.aborted && !isAbortError(thrown) && mounted.current) setError(thrown);
    } finally {
      if (running.current === controller) {
        running.current = null;
        if (mounted.current) setBusy(false);
      }
    }
  }

  const base = loaded ? exportBaseName(loaded.name) : '';

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        onFiles={(files) => void open(files)}
        title={s.dropTitle}
        hint={s.dropHint}
        compact={loaded !== null}
      />
      {busy && <ProgressBar value={null} label={s.reading} />}
      {error !== null && <ErrorNotice error={error} />}
      {loaded ? (
        <Pane
          title={s.resultTitle}
          footer={s.fileFacts(loaded.name, loaded.form.pageCount)}
          actions={
            loaded.form.fields.length > 0 ? (
              <>
                <DownloadButton
                  filename={`${base}.json`}
                  type="application/json"
                  content={() => formJson(loaded.form, loaded.name)}
                  label={s.downloadJson}
                />
                <DownloadButton
                  filename={`${base}.csv`}
                  type="text/csv"
                  content={() => formCsv(loaded.form)}
                  label={s.downloadCsv}
                />
              </>
            ) : null
          }
        >
          <Readout data={formReadout(loaded.form)} />
        </Pane>
      ) : (
        !busy && error === null && <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
      )}
    </ToolLayout>
  );
}
