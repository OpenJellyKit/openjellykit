'use client';

import { Eraser, FolderOpen, FolderTree, Files, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  scanFromFiles,
  walkEntries,
  type EntryLike,
  type FolderScan,
} from '@/engines/folder-entries';
import { cx } from '@/lib/cx';
import { ToolError, isAbortError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import {
  Button,
  Card,
  DownloadButton,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  ToolLayout,
  useDebouncedValue,
  useFieldValues,
  useInputLimits,
  useToolFileTarget,
} from '@/ui';
import { folderTree } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A custom layout, because no shell takes a folder. A dropped folder is walked
 * as a tree of entries, which also reveals empty folders; a picked folder
 * arrives as files with relative paths. Only names and sizes are collected.
 */

export default function FolderTreeGenerator() {
  const { values, set } = useFieldValues(fields);
  const { limits } = useInputLimits();
  const [scan, setScan] = useState<FolderScan | null>(null);
  const [walkFound, setWalkFound] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [dragging, setDragging] = useState(false);
  const walkController = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const folderInput = useRef<HTMLInputElement>(null);
  const filesInput = useRef<HTMLInputElement>(null);
  const maxFiles = limits.maxFiles;
  // Typing a pattern redraws a tree that may have many thousands of lines.
  const settled = useDebouncedValue(values, 200);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      walkController.current?.abort();
      walkController.current = null;
    };
  }, []);

  const result = useMemo(() => {
    if (!scan) return null;
    try {
      return { ok: true as const, value: folderTree(scan, settled) };
    } catch (failure) {
      return { ok: false as const, error: failure };
    }
  }, [scan, settled]);

  const tooMany = () => new ToolError(s.tooManyFiles(formatNumber(maxFiles, 0)));

  function abortWalk() {
    walkController.current?.abort();
    walkController.current = null;
    setWalkFound(null);
  }

  function takeFiles(list: FileList | readonly File[] | null) {
    const files = list ? [...list] : [];
    if (files.length === 0) return;
    abortWalk();
    if (files.length > maxFiles) {
      setScan(null);
      setError(tooMany());
      return;
    }
    setError(null);
    setScan(scanFromFiles(files));
  }

  async function takeEntries(roots: EntryLike[]) {
    walkController.current?.abort();
    const controller = new AbortController();
    walkController.current = controller;
    setWalkFound(0);
    setError(null);
    try {
      const found = await walkEntries(roots, {
        limit: maxFiles,
        signal: controller.signal,
        onProgress: (count) => {
          if (
            !mounted.current ||
            controller.signal.aborted ||
            walkController.current !== controller
          ) {
            return;
          }
          setWalkFound(count);
        },
      });
      if (!mounted.current || controller.signal.aborted || walkController.current !== controller) {
        return;
      }
      if (found.overLimit) {
        setScan(null);
        setError(tooMany());
      } else setScan(found);
    } catch (failure) {
      if (!mounted.current || controller.signal.aborted || walkController.current !== controller) {
        return;
      }
      if (!isAbortError(failure)) setError(failure);
    } finally {
      if (walkController.current === controller) {
        walkController.current = null;
        if (mounted.current) setWalkFound(null);
      }
    }
  }

  // Files dropped elsewhere on the page or handed over from the file launcher arrive here, as a
  // set of files: a folder given that way comes with its relative paths, like a picked one.
  useToolFileTarget({ paused: walkFound !== null, receive: takeFiles });

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    // Entries must be taken during the event: the browser empties the transfer afterwards.
    const roots = [...event.dataTransfer.items]
      .filter((item) => item.kind === 'file')
      .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
      .filter((entry): entry is FileSystemEntry => entry !== null);
    if (roots.length > 0) void takeEntries(roots as unknown as EntryLike[]);
    else takeFiles(event.dataTransfer.files);
  }

  function clear() {
    abortWalk();
    setScan(null);
    setError(null);
  }

  const pickerProps = {
    type: 'file',
    hidden: true,
    multiple: true,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      takeFiles(event.currentTarget.files);
      event.currentTarget.value = '';
    },
  } as const;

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
          {scan || error ? (
            <Button variant="ghost" icon={<Eraser aria-hidden="true" />} onClick={clear}>
              {s.clear}
            </Button>
          ) : null}
        </div>
        {/* Folder selection: supported under this name by Chromium, Safari and Firefox. */}
        <input ref={folderInput} {...pickerProps} {...{ webkitdirectory: '' }} />
        <input ref={filesInput} {...pickerProps} />
      </div>

      {walkFound !== null ? (
        <Card className="flex flex-wrap items-center gap-3 py-3">
          <div className="min-w-48 flex-1">
            <ProgressBar value={null} label={s.scanning} />
          </div>
          <span className="text-xs text-ink-soft" role="status">
            {s.scanned(formatNumber(walkFound, 0))}
          </span>
          <Button size="sm" icon={<X aria-hidden="true" />} onClick={abortWalk}>
            {s.cancel}
          </Button>
        </Card>
      ) : null}
      {error ? <ErrorNotice error={error} /> : null}
      {scan && scan.unreadable > 0 ? (
        <Notice tone="warn" role="status">
          {s.unreadable(scan.unreadable)}
        </Notice>
      ) : null}

      <Card className="py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
      </Card>

      <Pane
        title={s.resultTitle}
        actions={
          result?.ok ? (
            <DownloadButton
              filename="tree.txt"
              type="text/plain"
              content={result.value.text}
              label={s.download}
            />
          ) : null
        }
      >
        {result && !result.ok ? (
          <ErrorNotice error={result.error} />
        ) : result?.ok ? (
          <Readout data={result.value.readout} />
        ) : (
          <EmptyState icon={<FolderTree aria-hidden="true" />} title={s.emptyTitle}>
            {s.emptyHint}
          </EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
