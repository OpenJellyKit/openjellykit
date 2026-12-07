'use client';

import { ChevronLeft, ChevronRight, FileDown, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { replaceExtension } from '@/lib/files';
import { createWorkerClient, workerCallback } from '@/lib/worker';
import {
  Button,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  Notice,
  NumberInput,
  Pane,
  ProgressBar,
  Readout,
  ReadoutStatus,
  Select,
  ToolLayout,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type { ParquetSummary, PreviewPage } from './logic';
import type { ParquetWorkerApi } from './parquet.worker';
import { s } from './strings';

/*
 * No shell pages through a result or runs a cancellable export beside it, so this tool is
 * composed from the UI kit. Opening a file reads only its footer; each page of the preview reads
 * just the rows it shows; the CSV export runs in a worker of its own so it can be cancelled
 * without stopping the preview.
 */

const reader = createWorkerClient<ParquetWorkerApi>(
  () => new Worker(new URL('./parquet.worker.ts', import.meta.url), { type: 'module' }),
);
const exporter = createWorkerClient<ParquetWorkerApi>(
  () => new Worker(new URL('./parquet.worker.ts', import.meta.url), { type: 'module' }),
);

const PAGE_SIZES = ['25', '50', '100'] as const;
type PageSize = (typeof PAGE_SIZES)[number];

type Opened = { id: number; blob: Blob; name: string; summary: ParquetSummary };
type PageState =
  | { status: 'loading' }
  | { status: 'error'; error: unknown }
  | { status: 'ready'; page: PreviewPage };
type ExportState =
  | { status: 'running'; fraction: number }
  | { status: 'done'; blob: Blob; filename: string }
  | { status: 'error'; error: unknown };

let nextId = 0;

export default function ParquetViewer() {
  const runtime = useToolRuntime();
  const { checkFile, warnFile } = useInputLimits();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [start, setStart] = useState(0);
  const [pageSize, setPageSize] = useState<PageSize>('25');
  const [jump, setJump] = useState(1);
  const [loaded, setLoaded] = useState<{ key: string; state: PageState } | null>(null);
  const [exportState, setExportState] = useState<ExportState | null>(null);
  const openJob = useRef<AbortController | null>(null);
  const exportJob = useRef<AbortController | null>(null);
  const pageJob = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      openJob.current?.abort();
      openJob.current = null;
      exportJob.current?.abort();
      exportJob.current = null;
      pageJob.current?.abort();
      pageJob.current = null;
    };
  }, []);

  async function open(blob: Blob, name: string) {
    const refusal = checkFile({ name, size: blob.size });
    if (refusal) {
      setError(refusal);
      return;
    }
    openJob.current?.abort();
    exportJob.current?.abort();
    exportJob.current = null;
    // Cancelling a page stops the reader's worker, so it must happen before the new file is sent
    // to it, not when the next render cleans up, or the new file is interrupted with it.
    pageJob.current?.abort();
    pageJob.current = null;
    const controller = new AbortController();
    openJob.current = controller;
    setOpening(true);
    setError(null);
    setOpened(null);
    setExportState(null);
    setStart(0);
    setJump(1);
    try {
      const id = ++nextId;
      const summary = await reader.run((api) => api.open(id, blob), controller.signal);
      if (controller.signal.aborted || !mounted.current) return;
      setWarning(warnFile({ name, size: blob.size }));
      setOpened({ id, blob, name, summary });
    } catch (caught) {
      if (!controller.signal.aborted && !isAbortError(caught) && mounted.current) setError(caught);
    } finally {
      if (openJob.current === controller) {
        openJob.current = null;
        if (mounted.current) setOpening(false);
      }
    }
  }

  async function loadSample() {
    const { buildSample } = await import('./sample');
    if (!mounted.current) return;
    const bytes = buildSample();
    await open(new Blob([bytes as Uint8Array<ArrayBuffer>]), s.sampleName);
  }

  function close() {
    openJob.current?.abort();
    openJob.current = null;
    exportJob.current?.abort();
    exportJob.current = null;
    pageJob.current?.abort();
    pageJob.current = null;
    setOpened(null);
    setError(null);
    setWarning(null);
    setOpening(false);
    setExportState(null);
  }

  const size = Number(pageSize);
  const canRead = Boolean(opened && opened.summary.readableColumns > 0 && opened.summary.rows > 0);

  // The page being asked for; a result for any other key is stale and shows as loading.
  const pageKey = opened && canRead ? `${opened.id}:${start}:${size}` : null;
  const pageState: PageState =
    loaded && loaded.key === pageKey ? loaded.state : { status: 'loading' };

  useEffect(() => {
    if (!opened || !pageKey) return;
    const controller = new AbortController();
    pageJob.current = controller;
    reader
      .run((api) => api.page(opened.id, opened.blob, start, size), controller.signal)
      .then((page) => {
        if (!controller.signal.aborted)
          setLoaded({ key: pageKey, state: { status: 'ready', page } });
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted && !isAbortError(caught))
          setLoaded({ key: pageKey, state: { status: 'error', error: caught } });
      });
    return () => {
      controller.abort();
      if (pageJob.current === controller) pageJob.current = null;
    };
  }, [opened, pageKey, start, size]);

  async function runExport() {
    if (!opened) return;
    exportJob.current?.abort();
    const controller = new AbortController();
    exportJob.current = controller;
    setExportState({ status: 'running', fraction: 0 });
    try {
      const blob = await exporter.run(
        (api) =>
          api.exportCsv(
            opened.id,
            opened.blob,
            workerCallback((fraction: number) => {
              if (!controller.signal.aborted && mounted.current)
                setExportState({ status: 'running', fraction });
            }),
          ),
        controller.signal,
      );
      if (controller.signal.aborted || !mounted.current) return;
      setExportState({ status: 'done', blob, filename: replaceExtension(opened.name, 'csv') });
    } catch (caught) {
      if (controller.signal.aborted || isAbortError(caught) || !mounted.current) return;
      setExportState({ status: 'error', error: caught });
    } finally {
      if (exportJob.current === controller) exportJob.current = null;
    }
  }

  function cancelExport() {
    exportJob.current?.abort();
    exportJob.current = null;
    setExportState(null);
  }

  const rows = opened?.summary.rows ?? 0;
  const lastStart = rows > 0 ? Math.floor((rows - 1) / size) * size : 0;

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        compact={Boolean(opened)}
        title={s.dropTitle}
        hint={s.dropHint}
        onFiles={(files) => {
          const [file] = files;
          if (file) void open(file, file.name);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="ghost"
          icon={<Sparkles aria-hidden="true" />}
          onClick={() => void loadSample()}
        >
          {s.loadSample}
        </Button>
        {opened ? (
          <Button size="sm" variant="ghost" icon={<X aria-hidden="true" />} onClick={close}>
            {s.clear}
          </Button>
        ) : null}
      </div>

      <ReadoutStatus summary={opened?.summary.readout.summary} />
      {error ? <ErrorNotice error={error} /> : null}
      {opening ? <ProgressBar label={s.reading} /> : null}

      {!opened && !opening && !error ? (
        <Pane title={s.overview}>
          <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
        </Pane>
      ) : null}

      {opened ? (
        <>
          {warning ? <Notice tone="warn">{warning}</Notice> : null}
          <Pane
            title={s.dataTitle}
            flush
            actions={
              canRead && exportState?.status !== 'running' ? (
                <Button
                  size="sm"
                  icon={<FileDown aria-hidden="true" />}
                  onClick={() => void runExport()}
                >
                  {s.exportCsv}
                </Button>
              ) : null
            }
            footer={
              pageState.status === 'ready' && pageState.page.cells.length > 0
                ? s.showing(pageState.page.start + 1, pageState.page.end, rows)
                : null
            }
          >
            <ExportPanel state={exportState} onCancel={cancelExport} />
            {!canRead ? (
              <div className="p-3">
                <Notice tone={opened.summary.unreadable ? 'warn' : 'neutral'}>
                  {opened.summary.unreadable ?? s.noRows}
                </Notice>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-end gap-3 border-b border-line p-3">
                  <Button
                    size="sm"
                    icon={<ChevronLeft aria-hidden="true" />}
                    aria-label={s.previousLabel}
                    disabled={start === 0}
                    onClick={() => setStart(Math.max(0, start - size))}
                  >
                    {s.previous}
                  </Button>
                  <Button
                    size="sm"
                    icon={<ChevronRight aria-hidden="true" />}
                    aria-label={s.nextLabel}
                    disabled={start >= lastStart}
                    onClick={() => setStart(Math.min(lastStart, start + size))}
                  >
                    {s.next}
                  </Button>
                  <Select
                    label={s.pageSize}
                    value={pageSize}
                    options={PAGE_SIZES.map((value) => ({ value, label: value }))}
                    onChange={(value) => {
                      const next = Number(value);
                      setPageSize(value);
                      setStart(Math.floor(start / next) * next);
                    }}
                  />
                  <form
                    className="flex items-end gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const row = Math.min(Math.max(1, Math.floor(jump)), rows);
                      setStart(Math.floor((row - 1) / size) * size);
                    }}
                  >
                    <NumberInput
                      label={s.goToRow}
                      value={jump}
                      min={1}
                      max={rows}
                      step={1}
                      onChange={setJump}
                      className="w-36"
                    />
                    <Button size="sm" type="submit">
                      {s.go}
                    </Button>
                  </form>
                </div>
                <PageBody state={pageState} />
              </>
            )}
          </Pane>
          <Pane title={s.overview}>
            <Readout data={{ ...opened.summary.readout, summary: undefined }} />
          </Pane>
        </>
      ) : null}
    </ToolLayout>
  );
}

function ExportPanel({ state, onCancel }: { state: ExportState | null; onCancel: () => void }) {
  if (!state) return null;
  return (
    <div className="space-y-3 border-b border-line p-3">
      {state.status === 'running' ? (
        <div className="flex items-center gap-3">
          <ProgressBar value={state.fraction} label={s.exporting} className="flex-1" />
          <Button size="sm" variant="ghost" onClick={onCancel}>
            {s.cancel}
          </Button>
        </div>
      ) : null}
      {state.status === 'error' ? <ErrorNotice error={state.error} /> : null}
      {state.status === 'done' ? (
        <div className="flex flex-wrap items-center gap-3" role="status">
          <DownloadButton
            filename={state.filename}
            content={state.blob}
            label={state.filename}
            variant="primary"
            size="sm"
          />
          <span className="text-sm text-ink-soft">{s.exportNote}</span>
        </div>
      ) : null}
    </div>
  );
}

function PageBody({ state }: { state: PageState }) {
  if (state.status === 'loading') return <ProgressBar label={s.loadingRows} className="m-3" />;
  if (state.status === 'error')
    return (
      <div className="p-3">
        <ErrorNotice error={state.error} />
      </div>
    );
  const { page } = state;
  return (
    <div
      className="max-h-[36rem] overflow-auto"
      tabIndex={0}
      role="region"
      aria-label={s.tableLabel(page.start + 1, page.end)}
    >
      <table className="w-full text-sm">
        <caption className="sr-only">{s.tableLabel(page.start + 1, page.end)}</caption>
        <thead className="sticky top-0 bg-sunken text-left text-xs text-ink-soft">
          <tr>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              {s.rowNumber}
            </th>
            {page.columns.map((column, index) => (
              <th key={index} scope="col" className="px-3 py-2 align-bottom font-medium">
                <span className="block font-mono text-ink">{column.name}</span>
                <span className="block font-mono font-normal">{column.type}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {page.cells.map((row, rowIndex) => (
            <tr key={page.start + rowIndex} className="border-t border-line">
              <th
                scope="row"
                className="px-3 py-1.5 text-right font-normal whitespace-nowrap text-ink-soft tabular-nums"
              >
                {page.start + rowIndex + 1}
              </th>
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className="max-w-xs px-3 py-1.5 align-top font-mono text-xs break-words whitespace-pre-wrap"
                >
                  {cell === null ? (
                    <span className="text-ink-faint italic">{s.nullCell}</span>
                  ) : (
                    cell
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
