'use client';

import { FileText, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { code } from '@/lib/strings';
import { createWorkerClient, transfer } from '@/lib/worker';
import {
  Button,
  CopyButton,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  SafeHtml,
  ToolLayout,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { baseName, htmlFile, odtReadout, type OdtDocument } from './logic';
import type { OdtWorkerApi } from './odt.worker';
import { s } from './strings';

const worker = createWorkerClient<OdtWorkerApi>(
  () => new Worker(new URL('./odt.worker.ts', import.meta.url), { type: 'module' }),
);

type Source = { name: string; read: () => Promise<Uint8Array> };

type View =
  | { status: 'idle' }
  | { status: 'loading'; name: string }
  | { status: 'ready'; name: string; document: OdtDocument }
  | { status: 'error'; error: unknown };

const DOCUMENT_CLASS =
  'min-w-0 text-[15px] leading-7 break-words text-ink [&_a]:text-accent-text [&_a]:underline [&_h1]:mt-5 [&_h1]:mb-3 [&_h1]:text-2xl [&_h1]:font-semibold [&_h1:first-child]:mt-0 [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:mb-2 [&_h3]:text-lg [&_h3]:font-semibold [&_h4]:mt-3 [&_h4]:font-semibold [&_h5]:mt-3 [&_h5]:font-semibold [&_h6]:mt-3 [&_h6]:font-semibold [&_hr]:my-5 [&_hr]:border-line [&_li]:my-0.5 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_table]:my-3 [&_table]:block [&_table]:overflow-x-auto [&_td]:border [&_td]:border-line [&_td]:px-3 [&_td]:py-1 [&_td]:align-top [&_td_p]:my-0 [&_th]:border [&_th]:border-line [&_th]:bg-sunken [&_th]:px-3 [&_th]:py-1 [&_th]:text-left [&_th]:font-semibold [&_th_p]:my-0 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6';

export default function OdtViewer() {
  const runtime = useToolRuntime();
  const { checkFile } = useInputLimits();
  const [view, setView] = useState<View>({ status: 'idle' });
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  async function open(source: Source) {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setView({ status: 'loading', name: source.name });
    try {
      const bytes = await source.read();
      current.signal.throwIfAborted();
      const document = await worker.run(
        (api) => api.readOdt(transfer(bytes, [bytes.buffer as ArrayBuffer])),
        current.signal,
      );
      if (!current.signal.aborted) setView({ status: 'ready', name: source.name, document });
    } catch (error) {
      if (current.signal.aborted || isAbortError(error)) return;
      setView({ status: 'error', error });
    }
  }

  function onFiles(files: File[]) {
    const file = files[0];
    if (!file) return;
    const refusal = checkFile(file);
    if (refusal) {
      controller.current?.abort();
      setView({ status: 'error', error: refusal });
      return;
    }
    void open({ name: file.name, read: async () => new Uint8Array(await file.arrayBuffer()) });
  }

  function openSample() {
    void open({
      name: code`sample.odt`,
      read: async () => (await import('./sample')).buildSampleOdt(),
    });
  }

  function close() {
    controller.current?.abort();
    setView({ status: 'idle' });
  }

  const ready = view.status === 'ready' ? view : null;
  const stem = ready ? baseName(ready.name) : '';

  return (
    <ToolLayout>
      <Dropzone
        compact={view.status !== 'idle'}
        multiple={false}
        accept={runtime?.files?.accept}
        onFiles={onFiles}
        title={s.dropTitle}
        hint={s.dropHint}
      />
      <div className="flex flex-wrap gap-2">
        <Button icon={<Sparkles aria-hidden="true" />} onClick={openSample}>
          {s.loadSample}
        </Button>
        {view.status !== 'idle' ? (
          <Button variant="ghost" icon={<X aria-hidden="true" />} onClick={close}>
            {s.clear}
          </Button>
        ) : null}
      </div>

      {view.status === 'loading' ? (
        <Notice role="status">
          <ProgressBar label={s.readingFile(view.name)} />
          <span className="mt-2 block">{s.readingFile(view.name)}</span>
        </Notice>
      ) : null}
      {view.status === 'error' ? <ErrorNotice error={view.error} /> : null}

      {ready ? (
        <>
          <Notice role="status" tone="ok">
            {s.opened(ready.name, formatNumber(ready.document.words, 0))}
          </Notice>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <Pane
              title={ready.document.meta.title ?? ready.name}
              actions={
                <div className="flex flex-wrap gap-1">
                  <CopyButton
                    text={ready.document.text}
                    label={s.copyText}
                    what={s.copyWhat}
                    disabled={!ready.document.text.trim()}
                  />
                  <DownloadButton
                    filename={code`${stem}.txt`}
                    content={ready.document.text}
                    type="text/plain;charset=utf-8"
                    label={s.downloadText}
                  />
                  <DownloadButton
                    filename={code`${stem}.html`}
                    content={() => htmlFile(ready.document, stem || s.untitled)}
                    type="text/html;charset=utf-8"
                    label={s.downloadHtml}
                  />
                </div>
              }
            >
              {ready.document.text.trim() ? (
                <section
                  tabIndex={0}
                  aria-label={s.document}
                  className="max-h-[70vh] overflow-auto rounded-md focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <SafeHtml html={ready.document.html} className={DOCUMENT_CLASS} />
                </section>
              ) : (
                <p className="text-ink-soft">{s.emptyDocument}</p>
              )}
            </Pane>
            <Pane title={s.details}>
              <Readout data={odtReadout(ready.document)} />
            </Pane>
          </div>
        </>
      ) : null}

      {view.status === 'idle' ? (
        <Pane title={s.document}>
          <EmptyState icon={<FileText aria-hidden="true" />} title={s.emptyTitle}>
            {s.emptyText}
          </EmptyState>
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
