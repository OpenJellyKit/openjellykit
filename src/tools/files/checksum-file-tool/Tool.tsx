'use client';

import { Eraser, FileCheck2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { readText } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import type { Readout as ReadoutData } from '@/lib/readout';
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
  ReadoutStatus,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type { AlgorithmId } from './algorithms';
import type { ChecksumWorkerApi } from './checksum.worker';
import {
  createList,
  createReadout,
  listFileName,
  looksLikeList,
  parseList,
  verifyList,
  verifyReadout,
  verifyReport,
  type HashFile,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A batch of files and, to check them, a list: no shell takes both, so the
 * layout is composed from the kit. Hashing runs in a worker a chunk at a time;
 * cancelling ends the worker. Digests are kept for as long as their File is,
 * so checking again, or listing with the same algorithm, never reads a file twice.
 */
const worker = createWorkerClient<ChecksumWorkerApi>(
  () => new Worker(new URL('./checksum.worker.ts', import.meta.url), { type: 'module' }),
);
const digests = new WeakMap<File, Map<AlgorithmId, string>>();

type Item = { file: File; path: string };
type Done = {
  /** What the result was made from: it is shown only while these are unchanged. */
  basis: unknown[];
  readout: ReadoutData;
  download: { filename: string; label: string; content: () => string };
};

const keyOf = (item: Item) => `${item.path}\u0000${item.file.size}\u0000${item.file.lastModified}`;

export default function ChecksumFileTool() {
  const { values, set } = useFieldValues(fields);
  const { admit, checkText, checkTextFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [items, setItems] = useState<Item[]>([]);
  const [listText, setListText] = useState('');
  const [listSource, setListSource] = useState<string | null>(null);
  const [refused, setRefused] = useState<string[]>([]);
  const [listError, setListError] = useState<unknown>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ fraction: 0, label: '' });
  const [done, setDone] = useState<Done | null>(null);
  const [failure, setFailure] = useState<{ basis: unknown[]; error: unknown } | null>(null);
  const [stopped, setStopped] = useState(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const verifying = values.mode === 'verify';
  const basis = [items, verifying ? listText : null, values];
  const current = (held: { basis: unknown[] } | null) =>
    held !== null && held.basis.every((part, index) => part === basis[index]);

  function takeListText(text: string, source: string | null) {
    const tooLarge = checkText(text);
    setListError(tooLarge);
    if (tooLarge) return;
    setListText(text);
    setListSource(source);
  }

  function openList(file: File) {
    const tooLarge = checkTextFile(file);
    if (tooLarge) {
      setListError(tooLarge);
      return;
    }
    readText(file)
      .then((text) => takeListText(text, file.name))
      .catch((error: unknown) => setListError(error));
  }

  function addFiles(incoming: File[]) {
    let files = incoming;
    if (verifying) {
      // A list dropped together with the files it describes is the list, not a file to check.
      const list = files.find((file) => looksLikeList(file.name));
      if (list) {
        openList(list);
        files = files.filter((file) => file !== list);
      }
    }
    const seen = new Set(items.map(keyOf));
    const fresh: Item[] = [];
    for (const file of files) {
      const item = { file, path: file.webkitRelativePath || file.name };
      if (seen.has(keyOf(item))) continue;
      seen.add(keyOf(item));
      fresh.push(item);
    }
    const held = items.reduce((sum, item) => sum + item.file.size, 0);
    const intake = admit(
      fresh.map((item) => ({ ...item, name: item.path, size: item.file.size })),
      { count: items.length, bytes: held },
    );
    setRefused(intake.refused);
    if (intake.accepted.length) {
      setItems([...items, ...intake.accepted.map(({ file, path }) => ({ file, path }))]);
    }
  }

  async function run() {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const signal = abort.signal;
    const runBasis = basis;
    const batch = items;
    setRunning(true);
    setStopped(false);
    setFailure(null);
    setProgress({ fraction: 0, label: '' });

    const hash: HashFile = async (index, algorithm, onBytes) => {
      const file = batch[index]?.file;
      if (!file) return null;
      const known = digests.get(file)?.get(algorithm);
      if (known) {
        await onBytes(file.size);
        return known;
      }
      const digest = await worker.run(
        (api) => api.hashBlob(file, algorithm, workerCallback(onBytes)),
        signal,
      );
      if (!digest) return null;
      const byAlgorithm = digests.get(file) ?? new Map<AlgorithmId, string>();
      byAlgorithm.set(algorithm, digest.hex);
      digests.set(file, byAlgorithm);
      return digest.hex;
    };
    const onProgress = (doneBytes: number, total: number, file: number, files: number) => {
      const fraction = total ? doneBytes / total : 1;
      setProgress({ fraction, label: s.hashingProgress(file, files, Math.floor(fraction * 100)) });
    };
    const files = batch.map((item) => ({ path: item.path, size: item.file.size }));

    try {
      if (values.mode === 'verify') {
        const list = parseList(listText);
        const verification = await verifyList(list, files, hash, onProgress, signal);
        setDone({
          basis: runBasis,
          readout: verifyReadout(list, verification),
          download: {
            filename: 'checksum-report.txt',
            label: s.downloadReport,
            content: () => verifyReport(verification),
          },
        });
      } else {
        const created = await createList(
          files,
          values.algorithm,
          values.style,
          hash,
          onProgress,
          signal,
        );
        const filename = listFileName(created.algorithm);
        setDone({
          basis: runBasis,
          readout: createReadout(created),
          download: { filename, label: s.download(filename), content: () => created.text },
        });
      }
    } catch (error) {
      if (signal.aborted || isAbortError(error)) setStopped(true);
      else setFailure({ basis: runBasis, error });
    } finally {
      if (controller.current === abort) {
        controller.current = null;
        setRunning(false);
      }
    }
  }

  const total = items.reduce((sum, item) => sum + item.file.size, 0);
  const result = current(done) ? done : null;
  const error = current(failure) ? failure?.error : null;
  const canRun = items.length > 0 && (!verifying || listText.trim().length > 0);

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <IconButton
          label={s.clearAll}
          icon={<Eraser aria-hidden="true" />}
          disabled={!items.length || running}
          onClick={() => {
            setItems([]);
            setRefused([]);
          }}
        />
      </Card>

      <div className={verifying ? 'grid gap-4 lg:grid-cols-2' : undefined}>
        <Pane
          title={s.files}
          footer={items.length ? s.filesHeld(items.length, formatBytes(total)) : undefined}
        >
          <Dropzone
            accept={runtime?.files?.accept}
            title={verifying ? s.dropVerify : s.dropCreate}
            hint={s.dropHint}
            disabled={running}
            onFiles={addFiles}
          />
        </Pane>
        {verifying ? (
          <Pane title={s.list} footer={listSource ? s.listFrom(listSource) : undefined}>
            <div className="space-y-3">
              <TextArea
                label={s.list}
                hideLabel
                hint={s.listHelp}
                rows={7}
                value={listText}
                spellCheck={false}
                onChange={(text) => takeListText(text, null)}
              />
              <Dropzone
                compact
                multiple={false}
                paste={false}
                title={s.openList}
                hint={s.openListHint}
                disabled={running}
                onFiles={([file]) => file && openList(file)}
              />
            </div>
          </Pane>
        ) : null}
      </div>

      {refused.length ? (
        <Notice tone="warn" role="alert">
          {refused.join(' ')}
        </Notice>
      ) : null}
      {listError ? <ErrorNotice error={listError} /> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          icon={<FileCheck2 aria-hidden="true" />}
          disabled={!canRun || running}
          onClick={() => void run()}
        >
          {verifying ? s.verify : s.create}
        </Button>
        {running ? <Button onClick={() => controller.current?.abort()}>{s.cancel}</Button> : null}
      </div>

      <Pane
        title={s.result}
        actions={
          result && !running ? (
            <DownloadButton
              filename={result.download.filename}
              type="text/plain"
              label={result.download.label}
              content={result.download.content}
            />
          ) : null
        }
      >
        <ReadoutStatus summary={running ? undefined : result?.readout.summary} />
        {running ? (
          <ProgressBar label={progress.label || s.hashing} value={progress.fraction} />
        ) : error ? (
          <ErrorNotice error={error} />
        ) : result ? (
          <Readout data={{ ...result.readout, summary: undefined }} />
        ) : stopped ? (
          <Notice role="status">{s.cancelled}</Notice>
        ) : (
          <EmptyState icon={<FileCheck2 aria-hidden="true" />} title={s.nothingYet}>
            {verifying ? s.verifyHint : s.createHint}
          </EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
