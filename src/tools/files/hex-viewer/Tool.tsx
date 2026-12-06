'use client';

import { ChevronLeft, ChevronRight, FileSearch, Search, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import {
  Button,
  Card,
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
import { findNext, hexOffset, pageRange, pageReadout, parseOffset, parsePattern } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A custom layout: paging and "find next" move the cursor, which the
 * inspector shell has no way to do. The file is never read whole: each page
 * and each step of a search is a Blob slice.
 */

async function sliceBytes(file: Blob, start: number, end: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}

type Search = { fraction: number; controller: AbortController };
type Found = { text: string; tone: 'ok' | 'neutral' };

export default function HexViewer() {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [file, setFile] = useState<File | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [selectionLength, setSelectionLength] = useState(1);
  const [search, setSearch] = useState<Search | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [searchError, setSearchError] = useState<unknown>(null);
  const lastMatch = useRef<number | null>(null);

  const pageSize = Number(values.pageSize);
  const cursor = useMemo(() => {
    if (!file) return { ok: true as const, value: 0 };
    try {
      return { ok: true as const, value: parseOffset(values.offset, file.size) };
    } catch (error) {
      return { ok: false as const, error };
    }
  }, [file, values.offset]);

  const job = useMemo(
    () => (file && cursor.ok ? { file, cursor: cursor.value, values, selectionLength } : null),
    [file, cursor, values, selectionLength],
  );
  const { outcome } = useLiveResult(
    job,
    async (current, signal) => {
      if (!current) return null;
      const { start, end } = pageRange(
        current.cursor,
        current.file.size,
        Number(current.values.pageSize),
      );
      const bytes = await sliceBytes(current.file, start, end);
      signal.throwIfAborted();
      return pageReadout({
        bytes,
        start,
        size: current.file.size,
        cursor: current.cursor,
        selectionLength: current.selectionLength,
        options: current.values,
      });
    },
    60,
  );

  function take(files: File[]) {
    const next = files[0];
    if (!next) return;
    const tooLarge = checkFile(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    search?.controller.abort();
    setFile(next);
    set('offset', '');
    setSelectionLength(1);
    setFound(null);
    setSearchError(null);
    lastMatch.current = null;
  }

  function goTo(offset: number) {
    if (!file) return;
    set('offset', hexOffset(offset, file.size));
    setSelectionLength(1);
    setFound(null);
    lastMatch.current = null;
  }

  function setOffsetText(value: string) {
    set('offset', value);
    setSelectionLength(1);
    lastMatch.current = null;
  }

  async function runSearch() {
    if (!file || !cursor.ok) return;
    setFound(null);
    setSearchError(null);
    let pattern: Uint8Array;
    try {
      pattern = parsePattern(values.find, values.findAs);
    } catch (error) {
      setSearchError(error);
      return;
    }
    const controller = new AbortController();
    setSearch({ fraction: 0, controller });
    const from = lastMatch.current === cursor.value ? cursor.value + 1 : cursor.value;
    try {
      const result = await findNext((a, b) => sliceBytes(file, a, b), file.size, pattern, from, {
        signal: controller.signal,
        progress: (fraction) => setSearch({ fraction, controller }),
      });
      if (!result) {
        setFound({ text: s.notFound, tone: 'neutral' });
      } else {
        const where = hexOffset(result.offset, file.size);
        set('offset', where);
        setSelectionLength(pattern.length);
        lastMatch.current = result.offset;
        setFound({ text: result.wrapped ? s.foundWrapped(where) : s.found(where), tone: 'ok' });
      }
    } catch (error) {
      if (!isAbortError(error)) setSearchError(error);
    } finally {
      setSearch(null);
    }
  }

  const page = cursor.ok ? Math.floor(cursor.value / pageSize) : 0;
  const lastPage = file ? Math.max(0, Math.ceil(file.size / pageSize) - 1) : 0;

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept ?? []}
        multiple={false}
        onFiles={take}
        compact={Boolean(file)}
        title={file ? s.changeFile : s.dropTitle}
        hint={file ? file.name : s.dropHint}
      />
      {refusal ? <ErrorNotice error={refusal} /> : null}

      <Card className="py-3">
        <FieldsForm
          fields={fields}
          values={values}
          onChange={(key, value) => {
            if (key === 'offset') setOffsetText(String(value));
            else set(key, value as never);
          }}
          layout="grid"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            icon={<ChevronLeft aria-hidden="true" />}
            disabled={!file || !cursor.ok || page === 0}
            onClick={() => goTo(Math.max(0, (page - 1) * pageSize))}
          >
            {s.previousPage}
          </Button>
          <Button
            icon={<ChevronRight aria-hidden="true" />}
            disabled={!file || !cursor.ok || page >= lastPage}
            onClick={() => goTo((page + 1) * pageSize)}
          >
            {s.nextPage}
          </Button>
          {search ? (
            <Button icon={<X aria-hidden="true" />} onClick={() => search.controller.abort()}>
              {s.cancel}
            </Button>
          ) : (
            <Button
              variant="primary"
              icon={<Search aria-hidden="true" />}
              disabled={!file || !cursor.ok || values.find.trim() === ''}
              onClick={() => void runSearch()}
            >
              {s.findNext}
            </Button>
          )}
        </div>
        {search ? (
          <div className="mt-3">
            <ProgressBar value={search.fraction} label={s.searching} />
          </div>
        ) : null}
        {searchError ? (
          <div className="mt-3">
            <ErrorNotice error={searchError} />
          </div>
        ) : null}
        {found ? (
          <div className="mt-3">
            <Notice tone={found.tone === 'ok' ? 'ok' : 'neutral'} role="status">
              {found.text}
            </Notice>
          </div>
        ) : null}
      </Card>

      <Pane title={s.bytesTitle}>
        {!file ? (
          <EmptyState icon={<FileSearch aria-hidden="true" />} title={s.nothingYet}>
            {s.nothingYetHint}
          </EmptyState>
        ) : !cursor.ok ? (
          <ErrorNotice error={cursor.error} />
        ) : outcome && !outcome.ok ? (
          <ErrorNotice error={outcome.error} />
        ) : outcome?.ok && outcome.value ? (
          <Readout data={outcome.value} />
        ) : (
          <ProgressBar value={null} label={s.loading} />
        )}
      </Pane>
    </ToolLayout>
  );
}
