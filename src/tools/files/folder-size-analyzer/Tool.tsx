'use client';

import { Eraser, FolderOpen, FolderTree, Files, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { ToolError, isAbortError } from '@/lib/errors';
import { cx } from '@/lib/cx';
import { formatNumber } from '@/lib/format';
import {
  Button,
  Card,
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
} from '@/ui';
import { analyze, type Entry } from './logic';
import { fields } from './options';
import { entriesFromFiles, scanEntries, type EntryLike } from './scan';
import { s } from './strings';

/*
 * A custom layout: no shell takes a folder. Folders arrive by drop (walked
 * as a tree of entries) or through a folder picker; loose files through a
 * file picker. Only names and sizes are collected, so the limit that matters
 * is the number of files, not their size.
 */

type Scan = { found: number; controller: AbortController };

export default function FolderSizeAnalyzer() {
  const { values, set } = useFieldValues(fields);
  const { limits } = useInputLimits();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [scan, setScan] = useState<Scan | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [unreadable, setUnreadable] = useState(0);
  const [dragging, setDragging] = useState(false);
  const folderInput = useRef<HTMLInputElement>(null);
  const filesInput = useRef<HTMLInputElement>(null);
  const scanController = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const maxFiles = limits.maxFiles;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      scanController.current?.abort();
      scanController.current = null;
    };
  }, []);

  const readout = useMemo(() => {
    if (!entries) return null;
    try {
      return { ok: true as const, value: analyze(entries, values) };
    } catch (failure) {
      return { ok: false as const, error: failure };
    }
  }, [entries, values]);

  function tooMany() {
    return new ToolError(s.tooManyFiles(formatNumber(maxFiles, 0)));
  }

  function cancelScan() {
    scanController.current?.abort();
    scanController.current = null;
    setScan(null);
  }

  function takeFiles(list: FileList | null) {
    const files = list ? [...list] : [];
    if (files.length === 0) return;
    cancelScan();
    setUnreadable(0);
    if (files.length > maxFiles) {
      setError(tooMany());
      return;
    }
    setError(null);
    setEntries(entriesFromFiles(files));
  }

  async function takeEntries(roots: EntryLike[]) {
    scanController.current?.abort();
    const controller = new AbortController();
    scanController.current = controller;
    const isCurrent = () =>
      mounted.current && scanController.current === controller && !controller.signal.aborted;
    setScan({ found: 0, controller });
    setError(null);
    try {
      const result = await scanEntries(roots, {
        limit: maxFiles,
        signal: controller.signal,
        onProgress: (found) => {
          if (isCurrent()) setScan({ found, controller });
        },
      });
      if (!isCurrent()) return;
      if (result.overLimit) {
        setError(tooMany());
        return;
      }
      setUnreadable(result.unreadable);
      setEntries(result.entries);
    } catch (failure) {
      if (isCurrent() && !isAbortError(failure)) setError(failure);
    } finally {
      if (scanController.current === controller) {
        scanController.current = null;
        if (mounted.current) setScan(null);
      }
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    const items = [...event.dataTransfer.items].filter((item) => item.kind === 'file');
    // Entries must be taken during the event; the data transfer is emptied after it.
    const roots = items
      .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
      .filter((entry): entry is FileSystemEntry => entry !== null);
    if (roots.length > 0) void takeEntries(roots as unknown as EntryLike[]);
    else takeFiles(event.dataTransfer.files);
  }

  function clear() {
    cancelScan();
    setEntries(null);
    setError(null);
    setUnreadable(0);
  }

  return (
    <ToolLayout>
      <div
        onDragEnter={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={onDrop}
        data-dragging={dragging || undefined}
        className={cx(
          'flex flex-col items-center gap-3 rounded-lg border border-dashed border-field bg-surface px-6 py-8 text-center',
          'data-dragging:border-accent data-dragging:bg-accent-soft',
        )}
      >
        <FolderTree aria-hidden="true" className="size-6 text-ink-faint" />
        <p className="text-sm font-medium text-ink">{s.dropTitle}</p>
        <p className="text-xs text-ink-soft">{s.dropHint}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            variant="primary"
            icon={<FolderOpen aria-hidden="true" />}
            onClick={() => folderInput.current?.click()}
          >
            {s.chooseFolder}
          </Button>
          <Button icon={<Files aria-hidden="true" />} onClick={() => filesInput.current?.click()}>
            {s.chooseFiles}
          </Button>
          {entries || error ? (
            <Button variant="ghost" icon={<Eraser aria-hidden="true" />} onClick={clear}>
              {s.clear}
            </Button>
          ) : null}
        </div>
        <input
          ref={folderInput}
          type="file"
          hidden
          multiple
          // Folder selection: supported under this name by Chromium, Safari and Firefox.
          {...{ webkitdirectory: '' }}
          onChange={(event) => {
            takeFiles(event.currentTarget.files);
            event.currentTarget.value = '';
          }}
        />
        <input
          ref={filesInput}
          type="file"
          hidden
          multiple
          onChange={(event) => {
            takeFiles(event.currentTarget.files);
            event.currentTarget.value = '';
          }}
        />
      </div>

      {scan ? (
        <Card className="flex flex-wrap items-center gap-3 py-3">
          <div className="min-w-48 flex-1">
            <ProgressBar value={null} label={s.scanning} />
          </div>
          <span className="text-xs text-ink-soft" role="status">
            {s.scanned(formatNumber(scan.found, 0))}
          </span>
          <Button size="sm" icon={<X aria-hidden="true" />} onClick={cancelScan}>
            {s.cancel}
          </Button>
        </Card>
      ) : null}
      {error ? <ErrorNotice error={error} /> : null}
      {unreadable > 0 ? (
        <Notice tone="warn" role="status">
          {s.unreadable(unreadable)}
        </Notice>
      ) : null}

      <Card className="py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
      </Card>

      <Pane title={s.resultTitle}>
        {readout && !readout.ok ? (
          <ErrorNotice error={readout.error} />
        ) : readout?.ok ? (
          <Readout data={readout.value} />
        ) : (
          <EmptyState icon={<FolderTree aria-hidden="true" />} title={s.emptyTitle}>
            {s.emptyHint}
          </EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
