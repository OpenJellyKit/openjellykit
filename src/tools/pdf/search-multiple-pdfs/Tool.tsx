'use client';

import { FileSearch, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { extractPdfText } from '@/engines/pdf-text';
import { withTimeoutSignal } from '@/lib/abort';
import { isAbortError, ToolError } from '@/lib/errors';
import { readBytes } from '@/lib/files';
import { createWorkerClient } from '@/lib/worker';
import {
  Button,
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
  useLiveResult,
  useToolRuntime,
} from '@/ui';
import {
  buildMatcher,
  hasNoText,
  hitsCsv,
  indexSize,
  MAX_INDEX_CHARS,
  pageText,
  searchReadout,
  type IndexedPdf,
  type SearchResult,
} from './logic';
import { fields, type Options } from './options';
import type { SearchWorkerApi } from './search.worker';
import { s } from './strings';

/*
 * No shell takes many files and searches them together, so this tool is
 * composed from the UI kit. Each PDF's text is read once, as it arrives (pdf.js
 * parses in its own worker); every search then runs in a worker of its own,
 * with a time limit, because a pattern someone types can run for ever.
 */

const TIME_LIMIT_MS = 10_000;

const worker = createWorkerClient<SearchWorkerApi>(
  () => new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' }),
);

type Entry = {
  key: number;
  file: File;
  doc: IndexedPdf | null;
  error: unknown;
};

type Query = { docs: IndexedPdf[]; options: Options };

async function runSearch({ docs, options }: Query, signal: AbortSignal) {
  if (docs.length === 0) return null;
  // Syntax errors are caught here, where their detail is not lost.
  if (!buildMatcher(options)) return null;
  const { signal: limit, dispose } = withTimeoutSignal(signal, TIME_LIMIT_MS);
  try {
    return await worker.run<SearchResult>((api) => api.searchPdfs(docs, options), limit);
  } catch (error) {
    if (limit.aborted && !signal.aborted) {
      throw new ToolError(s.tookTooLong, { detail: s.tookTooLongDetail });
    }
    throw error;
  } finally {
    dispose();
  }
}

export default function SearchMultiplePdfs() {
  const runtime = useToolRuntime();
  const { admit } = useInputLimits();
  const { values, set } = useFieldValues(fields);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [refused, setRefused] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [reading, setReading] = useState<{
    key: number;
    label: string;
    fraction: number | null;
  } | null>(null);
  const pending = useRef<Entry[]>([]);
  const controller = useRef<AbortController | null>(null);
  const held = useRef({ count: 0, bytes: 0 });
  const indexed = useRef(0);
  const nextKey = useRef(0);

  async function readOne(entry: Entry, signal: AbortSignal): Promise<Entry> {
    try {
      const { pages } = await extractPdfText(await readBytes(entry.file), {
        signal,
        onPage: (done, total) =>
          setReading({
            key: entry.key,
            label: s.readingPage(entry.file.name, done + 1, total),
            fraction: done / total,
          }),
      });
      const doc = { name: entry.file.name, pages: pages.map((page) => pageText(page.runs)) };
      const size = indexSize([doc]);
      if (indexed.current + size > MAX_INDEX_CHARS) {
        return {
          ...entry,
          error: new ToolError(s.tooMuchText(entry.file.name), { detail: s.tooMuchTextDetail }),
        };
      }
      indexed.current += size;
      return { ...entry, doc };
    } catch (error) {
      if (signal.aborted || isAbortError(error)) throw error;
      return { ...entry, error };
    }
  }

  // One reading loop at a time; Clear aborts it and the next file starts a new one.
  async function drain() {
    if (controller.current) return;
    const own = new AbortController();
    controller.current = own;
    try {
      while (pending.current.length > 0 && !own.signal.aborted) {
        const entry = pending.current.shift() as Entry;
        setReading({ key: entry.key, label: entry.file.name, fraction: null });
        const done = await readOne(entry, own.signal);
        if (own.signal.aborted) return;
        setEntries((previous) => previous.map((item) => (item.key === done.key ? done : item)));
      }
    } catch (error) {
      if (!isAbortError(error) && !own.signal.aborted) throw error;
    } finally {
      if (controller.current === own) {
        controller.current = null;
        setReading(null);
      }
    }
  }

  useEffect(() => () => controller.current?.abort(), []);

  function take(files: File[]) {
    const intake = admit(files, held.current);
    setRefused(intake.refused);
    setWarnings(intake.warnings);
    if (intake.accepted.length === 0) return;
    held.current = {
      count: held.current.count + intake.accepted.length,
      bytes: held.current.bytes + intake.accepted.reduce((sum, file) => sum + file.size, 0),
    };
    const added = intake.accepted.map((file) => {
      nextKey.current += 1;
      return { key: nextKey.current, file, doc: null, error: null };
    });
    setEntries((previous) => [...previous, ...added]);
    pending.current.push(...added);
    void drain();
  }

  function clear() {
    controller.current?.abort();
    controller.current = null;
    pending.current = [];
    held.current = { count: 0, bytes: 0 };
    indexed.current = 0;
    setEntries([]);
    setRefused([]);
    setWarnings([]);
    setReading(null);
  }

  const docs = useMemo(() => entries.flatMap((entry) => (entry.doc ? [entry.doc] : [])), [entries]);
  const query = useMemo<Query>(() => ({ docs, options: values }), [docs, values]);
  const { outcome, pending: searching } = useLiveResult(query, runSearch, 250);
  const result = outcome?.ok ? outcome.value : null;
  const readout = useMemo(() => (result ? searchReadout(docs, result) : null), [docs, result]);

  function status(entry: Entry): string {
    if (entry.doc) {
      return hasNoText(entry.doc)
        ? s.fileNoText(entry.doc.pages.length)
        : s.fileReady(entry.doc.pages.length);
    }
    return entry.key === reading?.key ? s.fileReading : s.fileWaiting;
  }

  return (
    <ToolLayout>
      <Pane
        title={s.filesTitle}
        actions={
          entries.length > 0 ? (
            <Button size="sm" variant="ghost" icon={<Trash2 aria-hidden="true" />} onClick={clear}>
              {s.clear}
            </Button>
          ) : null
        }
      >
        <div className="flex flex-col gap-3">
          <Dropzone
            accept={runtime?.files?.accept}
            multiple
            onFiles={take}
            title={s.dropTitle}
            hint={s.dropHint}
            compact={entries.length > 0}
          />
          {refused.map((message) => (
            <Notice key={message} tone="danger" role="alert">
              {message}
            </Notice>
          ))}
          {warnings.map((message) => (
            <Notice key={message} tone="warn">
              {message}
            </Notice>
          ))}
          {reading ? <ProgressBar value={reading.fraction} label={reading.label} /> : null}
          {entries.length > 0 ? (
            <ul className="flex flex-col divide-y divide-line text-sm">
              {entries.map((entry) => (
                <li key={entry.key} className="flex flex-col gap-1 py-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="min-w-0 font-medium break-all text-ink">
                      {entry.file.name}
                    </span>
                    {entry.error ? null : <span className="text-ink-soft">{status(entry)}</span>}
                  </div>
                  {entry.error ? <ErrorNotice error={entry.error} /> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </Pane>
      <Pane title={s.searchTitle}>
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
      </Pane>
      <Pane
        title={s.resultTitle}
        actions={
          result && result.total > 0 ? (
            <DownloadButton
              size="sm"
              filename={s.csvName}
              content={() => hitsCsv(docs, result)}
              type="text/csv"
              label={s.download}
            />
          ) : null
        }
      >
        <div className="flex flex-col gap-4" aria-busy={searching}>
          {outcome && !outcome.ok ? <ErrorNotice error={outcome.error} /> : null}
          {searching && docs.length > 0 && values.query.trim() !== '' ? (
            <ProgressBar value={null} label={s.searching} />
          ) : null}
          {readout ? (
            <Readout data={readout} />
          ) : outcome && !outcome.ok ? null : (
            <EmptyState icon={<FileSearch aria-hidden="true" />} title={s.emptyTitle}>
              {entries.length === 0 ? s.emptyNoFiles : s.emptyNoQuery}
            </EmptyState>
          )}
        </div>
      </Pane>
    </ToolLayout>
  );
}
