'use client';

import { Eraser, FolderOpen, Files } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { isAbortError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import { createWorkerClient, workerCallback } from '@/lib/worker';
import {
  Button,
  Card,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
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
import { canPickFolders, droppedDirectories, walkEntries, type PickedFile } from './folder';
import type { HashWorkerApi } from './hash.worker';
import { findDuplicates, scanCsv, scanReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * Many files and folders in, a grouped report out: no shell takes a folder, so
 * the layout is composed from the kit. Hashing runs in a worker, one file per
 * call, and each digest is kept for as long as its File is, so changing an
 * option or adding files never reads a file twice.
 */
const worker = createWorkerClient<HashWorkerApi>(
  () => new Worker(new URL('./hash.worker.ts', import.meta.url), { type: 'module' }),
);
const digests = new WeakMap<File, string>();

const keyOf = (item: PickedFile) =>
  `${item.path}\u0000${item.file.size}\u0000${item.file.lastModified}`;

export default function DuplicateFileFinder() {
  const { values, set } = useFieldValues(fields);
  const { admit } = useInputLimits();
  const runtime = useToolRuntime();
  const [items, setItems] = useState<PickedFile[]>([]);
  const [refused, setRefused] = useState<string[]>([]);
  const [walkError, setWalkError] = useState(false);
  const [walking, setWalking] = useState(false);
  const [progress, setProgress] = useState<{ fraction: number; file: number; files: number }>({
    fraction: 0,
    file: 0,
    files: 0,
  });
  const folderInput = useRef<HTMLInputElement>(null);
  const ignoreDropzone = useRef(false);
  const itemsRef = useRef<PickedFile[]>(items);
  const walkController = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const [folders] = useState(canPickFolders);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      walkController.current?.abort();
      walkController.current = null;
    };
  }, []);

  useEffect(() => {
    if (folderInput.current) folderInput.current.webkitdirectory = true;
  }, []);

  function add(incoming: PickedFile[]) {
    const current = itemsRef.current;
    const seen = new Set(current.map(keyOf));
    const fresh = incoming.filter((item) => {
      const key = keyOf(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const held = current.reduce((sum, item) => sum + item.file.size, 0);
    const intake = admit(
      fresh.map((item) => ({ ...item, name: item.path, size: item.file.size })),
      { count: current.length, bytes: held },
    );
    setRefused(intake.refused);
    if (intake.accepted.length) {
      const next = [...current, ...intake.accepted.map(({ file, path }) => ({ file, path }))];
      itemsRef.current = next;
      setItems(next);
    }
  }

  function onDropCapture(event: DragEvent<HTMLDivElement>) {
    const entries = droppedDirectories(event.dataTransfer);
    if (!entries) return;
    // The drop zone still handles this event; what it would take is a placeholder.
    ignoreDropzone.current = true;
    setTimeout(() => (ignoreDropzone.current = false), 0);
    walkController.current?.abort();
    const controller = new AbortController();
    walkController.current = controller;
    setWalking(true);
    setWalkError(false);
    walkEntries(entries, controller.signal)
      .then((found) => {
        if (
          walkController.current !== controller ||
          controller.signal.aborted ||
          !mounted.current
        ) {
          return;
        }
        add(found);
      })
      .catch((error: unknown) => {
        if (
          walkController.current !== controller ||
          controller.signal.aborted ||
          isAbortError(error) ||
          !mounted.current
        ) {
          return;
        }
        setWalkError(true);
      })
      .finally(() => {
        if (walkController.current === controller) {
          walkController.current = null;
          if (mounted.current) setWalking(false);
        }
      });
  }

  const job = useMemo(() => ({ items, values }), [items, values]);
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal) => {
      if (current.items.length < 2) return null;
      const scan = current.items.map((item) => ({ path: item.path, size: item.file.size }));
      const result = await findDuplicates(
        scan,
        current.values,
        async (index, onBytes) => {
          signal.throwIfAborted();
          const file = current.items[index]?.file;
          if (!file) return null;
          const known = digests.get(file);
          if (known) return known;
          const digest = await worker.run(
            (api) =>
              api.hashBlob(
                file,
                workerCallback((bytes: number) => {
                  if (!signal.aborted) onBytes(bytes);
                }),
              ),
            signal,
          );
          digests.set(file, digest);
          return digest;
        },
        (done, total, file, files) => {
          if (!signal.aborted) setProgress({ fraction: total ? done / total : 1, file, files });
        },
        signal,
      );
      return { readout: scanReadout(scan, result), csv: () => scanCsv(scan, result) };
    },
    150,
  );

  const total = items.reduce((sum, item) => sum + item.file.size, 0);

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex items-center gap-1">
          {folders ? (
            <Button
              icon={<FolderOpen aria-hidden="true" />}
              onClick={() => folderInput.current?.click()}
            >
              {s.chooseFolder}
            </Button>
          ) : null}
          <IconButton
            label={s.clearAll}
            icon={<Eraser aria-hidden="true" />}
            disabled={!items.length && !walking}
            onClick={() => {
              walkController.current?.abort();
              walkController.current = null;
              itemsRef.current = [];
              setWalking(false);
              setWalkError(false);
              setItems([]);
              setRefused([]);
            }}
          />
        </div>
      </Card>
      {folders ? (
        <input
          ref={folderInput}
          type="file"
          multiple
          hidden
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const picked = [...(event.target.files ?? [])].map((file) => ({
              file,
              path: file.webkitRelativePath || file.name,
            }));
            event.target.value = '';
            add(picked);
          }}
        />
      ) : null}

      <div onDropCapture={onDropCapture}>
        <Pane
          title={s.files}
          footer={items.length ? s.filesHeld(items.length, formatBytes(total)) : undefined}
        >
          <Dropzone
            accept={runtime?.files?.accept}
            title={s.dropTitle}
            hint={s.dropHint}
            onFiles={(incoming) => {
              if (ignoreDropzone.current) return;
              add(incoming.map((file) => ({ file, path: file.webkitRelativePath || file.name })));
            }}
          />
          {walking ? (
            <div className="mt-3">
              <ProgressBar label={s.readingFolder} value={null} />
            </div>
          ) : null}
        </Pane>
      </div>

      {walkError ? (
        <Notice tone="danger" role="alert">
          {s.folderUnreadable}
        </Notice>
      ) : null}
      {refused.length ? (
        <Notice tone="warn" role="alert">
          {refused.join(' ')}
        </Notice>
      ) : null}

      <Pane
        title={s.results}
        actions={
          outcome?.ok && outcome.value && !pending ? (
            <DownloadButton
              filename="duplicates.csv"
              type="text/csv"
              label={s.downloadReport}
              content={outcome.value.csv}
            />
          ) : null
        }
      >
        {items.length >= 2 && pending ? (
          <div className="mb-4 flex items-center gap-3">
            <ProgressBar label={s.hashing} value={progress.fraction} />
            <span className="shrink-0 text-xs text-ink-faint">
              {progress.files ? s.hashingProgress(progress.file, progress.files) : null}
            </span>
          </div>
        ) : null}
        {items.length >= 2 && outcome && !outcome.ok ? (
          <ErrorNotice error={outcome.error} />
        ) : items.length >= 2 && outcome?.ok && outcome.value && !pending ? (
          <Readout data={outcome.value.readout} />
        ) : items.length < 2 ? (
          <EmptyState icon={<Files aria-hidden="true" />} title={s.nothingYet}>
            {items.length === 1 ? s.needTwo : s.addFiles}
          </EmptyState>
        ) : null}
      </Pane>
    </ToolLayout>
  );
}
