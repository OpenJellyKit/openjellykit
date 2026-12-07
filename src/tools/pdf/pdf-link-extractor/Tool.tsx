'use client';

import { FileText, Link2, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import { baseName, bytesToBlob, readBytes } from '@/lib/files';
import {
  Button,
  Card,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type { Extracted } from './extract';
import type * as LogicModule from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * No shell shows a report with a file to download beside it, so this tool is
 * composed from the UI kit. The PDF is read once; the options only change how
 * the links found are listed, so switching them is instant.
 */

type Source = { blob: Blob; name: string; warning: string | null };
type Progress = { fraction: number | null; label: string };
type Found = { extracted: Extracted; logic: typeof LogicModule };

export default function PdfLinkExtractor() {
  const runtime = useToolRuntime();
  const { checkFile, warnFile } = useInputLimits();
  const { values, set } = useFieldValues(fields);
  const [source, setSource] = useState<Source | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [found, setFound] = useState<Found | null>(null);
  const job = useRef<AbortController | null>(null);
  const sampleTicket = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      sampleTicket.current += 1;
      job.current?.abort();
      job.current = null;
    };
  }, []);

  function cancel() {
    job.current?.abort();
    job.current = null;
    setProgress(null);
  }

  async function read(next: Source) {
    cancel();
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    try {
      const [{ extractLinks }, logic, data] = await Promise.all([
        import('./extract'),
        import('./logic'),
        readBytes(next.blob),
      ]);
      signal.throwIfAborted();
      const extracted = await extractLinks(data, {
        signal,
        onLoading: () => {
          if (job.current === controller && !signal.aborted) {
            setProgress({ fraction: null, label: s.loading });
          }
        },
        onPage: (page, pages) => {
          if (job.current === controller && !signal.aborted) {
            setProgress({ fraction: (page - 1) / pages, label: s.pageOf(page, pages) });
          }
        },
      });
      if (job.current === controller && !signal.aborted) setFound({ extracted, logic });
    } catch (caught) {
      if (job.current === controller && !signal.aborted && !isAbortError(caught)) {
        setError(caught);
      }
    } finally {
      if (job.current === controller) {
        job.current = null;
        setProgress(null);
      }
    }
  }

  function take(blob: Blob, name: string) {
    sampleTicket.current += 1;
    cancel();
    setFound(null);
    const refusal = checkFile({ name, size: blob.size });
    if (refusal) {
      setError(refusal);
      return;
    }
    setError(null);
    const next = { blob, name, warning: warnFile({ name, size: blob.size }) };
    setSource(next);
    void read(next);
  }

  function clear() {
    sampleTicket.current += 1;
    cancel();
    setSource(null);
    setFound(null);
    setError(null);
  }

  async function loadSample() {
    const ticket = (sampleTicket.current += 1);
    try {
      const { buildSamplePdf } = await import('./logic');
      const bytes = await buildSamplePdf();
      if (sampleTicket.current !== ticket || !mounted.current) return;
      take(bytesToBlob(bytes, 'application/pdf'), s.sampleName);
    } catch (caught) {
      if (sampleTicket.current === ticket && mounted.current) setError(caught);
    }
  }

  const rows = useMemo(
    () => (found ? found.logic.linkRows(found.extracted.links, values) : null),
    [found, values],
  );
  const readout = useMemo(
    () =>
      found && rows
        ? found.logic.linksReadout(rows, found.extracted.pageCount, {
            group: values.group,
            truncated: found.extracted.truncated,
          })
        : null,
    [found, rows, values.group],
  );
  const running = progress !== null;

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        compact={Boolean(source)}
        disabled={running}
        title={s.dropTitle}
        hint={s.dropHint}
        onFiles={(files) => {
          const [file] = files;
          if (file) take(file, file.name);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          icon={<Sparkles aria-hidden="true" />}
          disabled={running}
          onClick={() => void loadSample()}
        >
          {s.loadSample}
        </Button>
        {source ? (
          <Button size="sm" variant="ghost" icon={<X aria-hidden="true" />} onClick={clear}>
            {s.clear}
          </Button>
        ) : null}
        {running ? (
          <Button size="sm" onClick={cancel}>
            {s.cancel}
          </Button>
        ) : null}
      </div>
      {source ? (
        <p className="flex min-w-0 items-center gap-2 text-sm text-ink">
          <FileText aria-hidden="true" className="size-4 shrink-0 text-ink-soft" />
          <span className="min-w-0 break-all">
            {s.selectedFile(source.name, formatBytes(source.blob.size))}
          </span>
        </p>
      ) : null}
      {source?.warning ? <Notice tone="warn">{source.warning}</Notice> : null}

      <Card>
        <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
      </Card>

      {progress ? <ProgressBar value={progress.fraction} label={progress.label} /> : null}
      {error ? <ErrorNotice error={error} /> : null}

      <Pane
        title={s.resultTitle}
        actions={
          found && rows && source && rows.length > 0 ? (
            <DownloadButton
              size="sm"
              filename={s.csvName(baseName(source.name) || source.name)}
              content={() => found.logic.linksCsv(rows, values.group)}
              type="text/csv"
              label={s.download}
            />
          ) : null
        }
      >
        {readout ? (
          <Readout data={readout} />
        ) : (
          <EmptyState icon={<Link2 aria-hidden="true" />} title={s.emptyTitle}>
            {s.emptyHint}
          </EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
