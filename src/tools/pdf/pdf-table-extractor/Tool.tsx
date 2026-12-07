'use client';

import { Search, Sparkles, X } from 'lucide-react';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { bytesToBlob, readBytes } from '@/lib/files';
import { openPdf, type PDFDocumentProxy } from '@/lib/vendor/pdfjs';
import {
  Button,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  ReadoutStatus,
  Skeleton,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { fields, type Options } from './options';
import type { Found } from './run';
import { buildSamplePdf } from './sample';
import { s } from './strings';

/*
 * No shell shows a result that the person corrects before saving it, so this
 * tool is composed from the UI kit: open one PDF, find its tables page by
 * page (pdf.js reads each page in its own worker; detection is pure and
 * fast), then show each page with its tables outlined and each table as a
 * preview with its column guides, and save whatever the person has
 * corrected. The detection and the results view load with the first search.
 */

const Results = lazy(() => import('./Results'));

const READ_FIELDS = { pages: fields.pages };

type Opened = { name: string; doc: PDFDocumentProxy; warning: string | null };
type Job = { fraction: number | null; label: string };

function countTables(found: Found): { tables: number; pagesWith: number } {
  let tables = 0;
  let pagesWith = 0;
  for (const page of found.pages) {
    const count = found.tables[page.number]?.length ?? 0;
    tables += count;
    if (count > 0) pagesWith += 1;
  }
  return { tables, pagesWith };
}

export default function PdfTableExtractor() {
  const runtime = useToolRuntime();
  const { checkFile, warnFile } = useInputLimits();
  const { values, set } = useFieldValues(fields);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [opening, setOpening] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [searches, setSearches] = useState(0);
  const docRef = useRef<PDFDocumentProxy | null>(null);
  const openJob = useRef(0);
  const findJob = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      openJob.current += 1;
      findJob.current?.abort();
      findJob.current = null;
      void docRef.current?.loadingTask.destroy();
      docRef.current = null;
    };
  }, []);

  function forget() {
    openJob.current += 1;
    findJob.current?.abort();
    findJob.current = null;
    void docRef.current?.loadingTask.destroy();
    docRef.current = null;
    setOpening(false);
    setOpened(null);
    setFound(null);
    setJob(null);
  }

  async function open(file: Blob, name: string) {
    const refusal = checkFile({ name, size: file.size });
    if (refusal) {
      openJob.current += 1;
      setOpening(false);
      setError(refusal);
      return;
    }
    forget();
    const ticket = ++openJob.current;
    setError(null);
    setOpening(true);
    try {
      const doc = await openPdf(await readBytes(file));
      if (ticket !== openJob.current || !mounted.current) {
        void doc.loadingTask.destroy();
        return;
      }
      docRef.current = doc;
      setOpened({ name, doc, warning: warnFile({ name, size: file.size }) });
    } catch (caught) {
      if (ticket === openJob.current && mounted.current) setError(caught);
    } finally {
      if (ticket === openJob.current && mounted.current) setOpening(false);
    }
  }

  async function loadSample() {
    const ticket = ++openJob.current;
    setOpening(false);
    setError(null);
    try {
      const sample = bytesToBlob(await buildSamplePdf(), 'application/pdf');
      if (ticket !== openJob.current || !mounted.current) return;
      await open(sample, s.sampleName);
    } catch (caught) {
      if (ticket === openJob.current && mounted.current) setError(caught);
    }
  }

  async function find() {
    if (!opened) return;
    findJob.current?.abort();
    const controller = new AbortController();
    findJob.current = controller;
    const { signal } = controller;
    setError(null);
    setFound(null);
    setJob({ fraction: null, label: s.loadingEngine });
    try {
      const { findTables } = await import('./run');
      const result = await findTables(opened.doc, values.pages, {
        signal,
        onPage: (done, total) => {
          if (findJob.current === controller && !signal.aborted) {
            setJob({ fraction: done / total, label: s.readingPage(done + 1, total) });
          }
        },
      });
      if (findJob.current !== controller || signal.aborted) return;
      setFound(result);
      setSearches((count) => count + 1);
    } catch (caught) {
      if (findJob.current === controller && !signal.aborted && !isAbortError(caught)) {
        setError(caught);
      }
    } finally {
      if (findJob.current === controller) {
        findJob.current = null;
        setJob(null);
      }
    }
  }

  function cancel() {
    findJob.current?.abort();
    findJob.current = null;
    setJob(null);
  }

  const counts = found ? countTables(found) : null;
  const summary =
    found && counts
      ? {
          tone: counts.tables > 0 ? ('ok' as const) : ('warn' as const),
          text: s.summary(counts.tables, counts.pagesWith, found.pages.length),
        }
      : undefined;

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        compact={Boolean(opened)}
        title={s.dropTitle}
        hint={s.dropHint}
        disabled={opening || job !== null}
        onFiles={(files) => {
          const [file] = files;
          if (file) void open(file, file.name);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        {opened ? (
          <>
            <span className="text-sm break-all text-ink-soft">
              {s.fileLine(opened.name, opened.doc.numPages)}
            </span>
            <Button size="sm" variant="ghost" icon={<X aria-hidden="true" />} onClick={forget}>
              {s.clear}
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            icon={<Sparkles aria-hidden="true" />}
            disabled={opening}
            onClick={() => void loadSample()}
          >
            {s.loadSample}
          </Button>
        )}
      </div>

      {opened?.warning ? <Notice tone="warn">{opened.warning}</Notice> : null}
      {opening ? <ProgressBar value={null} label={s.loadingEngine} /> : null}

      {opened ? (
        <Pane title={s.settings}>
          <div className="flex flex-wrap items-end gap-3">
            <FieldsForm
              fields={READ_FIELDS}
              values={values}
              onChange={(key, value) => set(key, value as Options[typeof key])}
              layout="row"
              className="min-w-0 flex-1"
            />
            {job ? (
              <Button onClick={cancel} icon={<X aria-hidden="true" />}>
                {s.cancel}
              </Button>
            ) : (
              <Button
                variant="primary"
                icon={<Search aria-hidden="true" />}
                onClick={() => void find()}
              >
                {found ? s.findAgain : s.find}
              </Button>
            )}
          </div>
          {job ? <ProgressBar className="mt-3" value={job.fraction} label={job.label} /> : null}
        </Pane>
      ) : null}

      {error ? <ErrorNotice error={error} /> : null}
      <ReadoutStatus summary={summary} />

      {!opened && !opening && !error ? (
        <Pane title={s.resultsTitle}>
          <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
        </Pane>
      ) : null}

      {found && opened ? (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <Results
            key={searches}
            name={opened.name}
            doc={opened.doc}
            found={found}
            update={(change) => setFound((previous) => (previous ? change(previous) : previous))}
            values={values}
            set={set}
          />
        </Suspense>
      ) : null}
    </ToolLayout>
  );
}
