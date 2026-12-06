'use client';

import { FileStack, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { describeError, isAbortError } from '@/lib/errors';
import { readBytes } from '@/lib/files';
import { createWorkerClient, transfer } from '@/lib/worker';
import {
  Button,
  DownloadButton,
  Dropzone,
  EmptyState,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  ToolLayout,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type { CountReply, CountWorkerApi } from './count.worker';
import { countsCsv, countsReadout, type CountResult } from './logic';
import { s } from './strings';

/*
 * No shell takes many files and reports on them together, so this tool is
 * composed from the UI kit. Files are counted one at a time in a worker as
 * they arrive; pdf-lib parses on the thread it runs on, and a large PDF
 * would otherwise freeze the page.
 */

const worker = createWorkerClient<CountWorkerApi>(
  () => new Worker(new URL('./count.worker.ts', import.meta.url), { type: 'module' }),
);

async function countOne(file: File, signal: AbortSignal): Promise<CountResult> {
  try {
    const data = await readBytes(file);
    signal.throwIfAborted();
    const result = await worker.run<CountReply>(
      (api) => api.count(transfer(data, [data.buffer])),
      signal,
    );
    if (result.ok) return { name: file.name, ok: true, count: result.count };
    return {
      name: file.name,
      ok: false,
      message: result.error.message,
      detail: result.error.detail,
    };
  } catch (error) {
    if (signal.aborted || isAbortError(error)) throw error;
    const description = describeError(error);
    return { name: file.name, ok: false, message: description.message, detail: description.detail };
  }
}

export default function PdfPageCounter() {
  const runtime = useToolRuntime();
  const { admit } = useInputLimits();
  const [results, setResults] = useState<CountResult[]>([]);
  const [added, setAdded] = useState({ count: 0, bytes: 0 });
  const [refused, setRefused] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const pending = useRef<File[]>([]);
  const controller = useRef<AbortController | null>(null);
  // Counts what has been taken so far, between renders.
  const held = useRef({ count: 0, bytes: 0 });

  // One counting loop at a time; Clear aborts it and the next file starts a new one.
  async function drain() {
    if (controller.current) return;
    const own = new AbortController();
    controller.current = own;
    try {
      while (pending.current.length > 0 && !own.signal.aborted) {
        const file = pending.current.shift() as File;
        const result = await countOne(file, own.signal);
        if (own.signal.aborted) return;
        setResults((previous) => [...previous, result]);
      }
    } catch (error) {
      if (!isAbortError(error) && !own.signal.aborted) throw error;
    } finally {
      if (controller.current === own) controller.current = null;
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
    setAdded(held.current);
    pending.current.push(...intake.accepted);
    void drain();
  }

  function clear() {
    controller.current?.abort();
    controller.current = null;
    pending.current = [];
    held.current = { count: 0, bytes: 0 };
    setAdded(held.current);
    setResults([]);
    setRefused([]);
    setWarnings([]);
  }

  const readout = useMemo(() => countsReadout(results), [results]);
  const busy = results.length < added.count;

  return (
    <ToolLayout>
      <Pane
        title={s.filesTitle}
        actions={
          added.count > 0 ? (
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
            compact={added.count > 0}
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
        </div>
      </Pane>
      <Pane
        title={s.resultTitle}
        actions={
          results.length > 0 ? (
            <DownloadButton
              size="sm"
              filename={s.csvName}
              content={() => countsCsv(results)}
              type="text/csv"
              label={s.download}
            />
          ) : null
        }
      >
        <div className="flex flex-col gap-4">
          {busy ? (
            <ProgressBar
              value={added.count > 0 ? results.length / added.count : null}
              label={s.counting(results.length + 1, added.count)}
            />
          ) : null}
          {readout ? (
            <Readout data={readout} />
          ) : busy ? null : (
            <EmptyState icon={<FileStack aria-hidden="true" />} title={s.emptyTitle}>
              {s.emptyHint}
            </EmptyState>
          )}
        </div>
      </Pane>
    </ToolLayout>
  );
}
