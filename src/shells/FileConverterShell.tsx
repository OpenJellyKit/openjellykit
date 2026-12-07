'use client';

import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { abortError, describeError, isAbortError } from '@/lib/errors';
import type { Fields, FieldValues } from '@/lib/fields';
import type { OutputFile } from '@/lib/files';
import { limitStrings } from '@/strings/limits';
import { s } from '@/strings/shells/file';
import {
  Card,
  Dropzone,
  FieldsForm,
  Notice,
  preloadResultBar,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type * as FileConverterQueueModule from './FileConverterQueue';
import type { CombinedState, QueueItem } from './FileConverterQueue';

let queuePromise: Promise<typeof FileConverterQueueModule> | null = null;

function loadQueue() {
  queuePromise ??= import('./FileConverterQueue').catch((error) => {
    queuePromise = null;
    throw error;
  });
  return queuePromise;
}

/** Starts fetching the post-drop queue chunk before files land. */
export function preloadQueue(): void {
  void loadQueue().catch(() => undefined);
}

const LazyFileConverterQueue = lazy(loadQueue);

export type FileJobContext = {
  /** Fires when the person cancels. Pass it on, or check it between steps. */
  signal: AbortSignal;
  /**
   * Reports progress: a fraction from 0 to 1, or null when unknown. The label
   * replaces the status text, e.g. "Loading PDF engine" or "Page 3 of 20".
   */
  progress: (fraction: number | null, label?: string) => void;
};

type NoFields = Record<never, never>;
type MaybeMany = OutputFile | OutputFile[];

/** A finished run, as a tool's `headline` sees it. */
export type FileRun<F extends Fields = NoFields> = {
  /** The files that were worked on, in order. In `each` mode, only those that finished. */
  inputs: readonly File[];
  /** Everything that was made from them. */
  outputs: readonly OutputFile[];
  /** The options as they stand. */
  options: FieldValues<F>;
};

/** What a tool says about a finished run: the headline, and the rest of the sentence set apart. */
export type FileHeadline = string | { headline: string; detail?: string };

type CommonProps<F extends Fields> = {
  /**
   * MIME types, wildcards and extensions the tool accepts. Leave it out when
   * meta.ts declares `accepts`: the shell uses that list, so the two cannot
   * drift apart.
   */
  accept?: readonly string[];
  /** Option fields, as a module-level constant. */
  fields?: F;
  /**
   * Values the options start from instead of their defaults. On a preset
   * route the preset's values are applied on top of these.
   */
  initialValues?: Partial<FieldValues<F>>;
  /** Text of the main button, e.g. "Merge PDFs". Default "Convert". */
  actionLabel?: string;
  /** Name of the archive for "Download all". Default "files.zip". */
  zipName?: string;
  /** Dropzone heading, e.g. "Drop images here". */
  dropTitle?: string;
  dropHint?: string;
  /** Extra detail per input file, shown next to its size: "12 pages". */
  describe?: (file: File, options: { signal: AbortSignal }) => Promise<string | undefined>;
  /** Show image thumbnails for inputs and outputs. */
  thumbnails?: boolean;
  /**
   * What the result bar says was made, when the tool can say it better than a
   * count of files: "Merged 2 files into one PDF", with "21 pages" as the
   * detail. Called once a run has finished whole; return nothing to keep the
   * shell's own words, and leave `detail` out to keep the shell's account of
   * the sizes. A run that stopped early or lost a file is always reported by
   * the shell.
   */
  headline?: (run: FileRun<F>) => FileHeadline | null | undefined;
};

export type FileConverterEachProps<F extends Fields> = CommonProps<F> & {
  /** Each file is converted on its own. This is the default. */
  mode?: 'each';
  /** Converts one file into one or more output files. */
  convert: (file: File, options: FieldValues<F>, context: FileJobContext) => Promise<MaybeMany>;
  /** Allow more than one file. Default true, or false when meta.ts says `accepts.maxFiles: 1`. */
  multiple?: boolean;
  /** Start converting as soon as files are added. Use when there are no options to set. */
  autoRun?: boolean;
};

export type FileConverterCombineProps<F extends Fields> = CommonProps<F> & {
  /** All files are processed together into one result (merge, zip). */
  mode: 'combine';
  /** Receives the files in the order shown, which the person can rearrange. */
  combine: (files: File[], options: FieldValues<F>, context: FileJobContext) => Promise<MaybeMany>;
  /** Fewest files needed before the action is enabled. Default: `accepts.minFiles` from meta.ts, or 1. */
  minFiles?: number;
};

export type FileConverterShellProps<F extends Fields = NoFields> =
  FileConverterEachProps<F> | FileConverterCombineProps<F>;

/** What the shell said about the last batch of files it was given. */
type Intake = { refused: string[]; refusedCount: number; warnings: string[] };

type DescribeFn = (file: File, options: { signal: AbortSignal }) => Promise<string | undefined>;

type DescribeTask = {
  id: string;
  file: File;
  controller: AbortController;
  describe: DescribeFn;
};

const NO_FIELDS: Fields = {};
const IDLE_COMBINED: CombinedState = { status: 'idle', progress: null, outputs: [] };
let sequence = 0;

/**
 * Concurrency ceiling for per-file `describe()` probes: 1 on coarse/mobile pointers
 * to avoid spiking decode memory on phones, 2 on desktop.
 */
function describeConcurrency(): number {
  return typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)')?.matches ? 1 : 2;
}

function abortDescribeTasks(queue: DescribeTask[], active: Map<string, AbortController>): void {
  const pending = queue.splice(0);
  for (const task of pending) task.controller.abort();
  const inFlight = [...active.values()];
  active.clear();
  for (const abort of inFlight) abort.abort();
}

/** The options as text, to tell whether they changed since a run. */
function snapshot(values: unknown): string {
  try {
    return JSON.stringify(values) ?? '';
  } catch {
    return '';
  }
}

function toArray(result: MaybeMany): OutputFile[] {
  return Array.isArray(result) ? result : [result];
}

/** Rejects as soon as the signal fires, even if the work ignores it. */
function withAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/** Limits progress updates to a few per second so React is not flooded. */
function throttledProgress(apply: (fraction: number | null, label?: string) => void) {
  let last = 0;
  return (fraction: number | null, label?: string) => {
    const now = performance.now();
    if (fraction === null || fraction >= 1 || label !== undefined || now - last > 80) {
      last = now;
      apply(fraction === null ? null : Math.min(1, Math.max(0, fraction)), label);
    }
  };
}

/**
 * Shell for tools that take files and produce files: converters, compressors,
 * mergers, splitters, archivers. Provides drag and drop, paste, a file queue
 * with per-file progress, cancel, and the result bar: what was made, then
 * Save (one file, or all as a ZIP), Copy for a single picture, and Share
 * where the browser can share the files.
 *
 * Files over the tool's `limits` (too large, too many, too much in total) are
 * turned away with a message when they are added, before anything is read.
 */
export function FileConverterShell<F extends Fields = NoFields>(props: FileConverterShellProps<F>) {
  const { fields, initialValues, actionLabel, zipName = 'files.zip' } = props;
  const { describe, thumbnails } = props;
  const runtime = useToolRuntime();
  const { admit } = useInputLimits();
  const accept = props.accept ?? runtime?.files?.accept ?? [];
  const combineMode = props.mode === 'combine';
  const multiple = combineMode ? true : (props.multiple ?? runtime?.files?.maxFiles !== 1);
  const autoRun = !combineMode && Boolean(props.autoRun);
  const minFiles = combineMode ? (props.minFiles ?? runtime?.files?.minFiles ?? 1) : 1;

  const definition = (fields ?? NO_FIELDS) as F;
  const { values, set } = useFieldValues(definition, { initialValues });
  const [items, setItems] = useState<QueueItem[]>([]);
  const [combined, setCombined] = useState<CombinedState>(IDLE_COMBINED);
  const [running, setRunning] = useState(false);
  const [intake, setIntake] = useState<Intake | null>(null);
  const [announcement, setAnnouncement] = useState('');
  // The options the last run used, which file of how many is being worked on,
  // and whether that run was cancelled: what the result bar reports.
  const [ranWith, setRanWith] = useState<{ key: string; values: FieldValues<F> } | null>(null);
  const [batch, setBatch] = useState<{ at: number; of: number } | null>(null);
  const [stopped, setStopped] = useState(false);
  const [startedWithFocus, setStartedWithFocus] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const describeQueue = useRef<DescribeTask[]>([]);
  const describeActive = useRef<Map<string, AbortController>>(new Map());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const pending = describeQueue.current;
    const active = describeActive.current;
    return () => {
      mounted.current = false;
      controller.current?.abort();
      abortDescribeTasks(pending, active);
    };
  }, []);

  function update(id: string, patch: Partial<QueueItem>) {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function pumpDescribes() {
    if (!mounted.current) return;
    const limit = describeConcurrency();
    while (describeActive.current.size < limit && describeQueue.current.length > 0) {
      const task = describeQueue.current.shift();
      if (!task || task.controller.signal.aborted) continue;
      describeActive.current.set(task.id, task.controller);
      let work: Promise<string | undefined>;
      try {
        work = Promise.resolve(task.describe(task.file, { signal: task.controller.signal }));
      } catch {
        if (describeActive.current.get(task.id) === task.controller) {
          describeActive.current.delete(task.id);
        }
        continue;
      }
      void work
        .then(
          (info) => {
            if (
              mounted.current &&
              !task.controller.signal.aborted &&
              describeActive.current.get(task.id) === task.controller
            ) {
              update(task.id, { info });
            }
          },
          () => undefined,
        )
        .finally(() => {
          if (describeActive.current.get(task.id) === task.controller) {
            describeActive.current.delete(task.id);
          }
          if (mounted.current) pumpDescribes();
        });
    }
  }

  function cancelDescribe(id: string) {
    const pending = describeQueue.current;
    for (let index = pending.length - 1; index >= 0; index -= 1) {
      if (pending[index]?.id === id) {
        const [removed] = pending.splice(index, 1);
        removed?.controller.abort();
      }
    }
    const active = describeActive.current.get(id);
    if (active) {
      describeActive.current.delete(id);
      active.abort();
      pumpDescribes();
    }
  }

  async function runEach(targets: QueueItem[]) {
    if (props.mode === 'combine' || targets.length === 0) return;
    const abort = new AbortController();
    controller.current = abort;
    setRunning(true);
    setRanWith({ key: snapshot(values), values });
    setStopped(false);
    setAnnouncement(s.announceStart(targets.length));
    let finished = 0;
    let failed = 0;
    try {
      for (const [index, target] of targets.entries()) {
        if (abort.signal.aborted) break;
        setBatch({ at: index + 1, of: targets.length });
        update(target.id, {
          status: 'working',
          progress: null,
          label: undefined,
          error: undefined,
          outputs: [],
        });
        const context: FileJobContext = {
          signal: abort.signal,
          progress: throttledProgress((progress, label) => {
            if (abort.signal.aborted) return;
            update(target.id, label === undefined ? { progress } : { progress, label });
          }),
        };
        try {
          const result = await withAbort(props.convert(target.file, values, context), abort.signal);
          update(target.id, {
            status: 'done',
            progress: 1,
            label: undefined,
            outputs: toArray(result),
          });
          finished += 1;
        } catch (error) {
          if (abort.signal.aborted || isAbortError(error)) {
            update(target.id, { status: 'idle', progress: null, label: undefined });
            break;
          }
          update(target.id, { status: 'error', progress: null, label: undefined, error });
          failed += 1;
        }
      }
    } finally {
      if (controller.current === abort) controller.current = null;
      setRunning(false);
      setBatch(null);
      setStopped(abort.signal.aborted);
      setAnnouncement(
        abort.signal.aborted ? s.announceCancelled : s.announceFinished(finished, failed),
      );
    }
  }

  async function runCombine() {
    if (props.mode !== 'combine') return;
    const abort = new AbortController();
    controller.current = abort;
    setRunning(true);
    setRanWith({ key: snapshot(values), values });
    setCombined({ status: 'working', progress: null, outputs: [] });
    setAnnouncement(s.announceWorking);
    const context: FileJobContext = {
      signal: abort.signal,
      progress: throttledProgress((progress, label) => {
        if (abort.signal.aborted) return;
        setCombined((current) => ({ ...current, progress, label: label ?? current.label }));
      }),
    };
    try {
      const result = await withAbort(
        props.combine(
          items.map((item) => item.file),
          values,
          context,
        ),
        abort.signal,
      );
      setCombined({ status: 'done', progress: 1, outputs: toArray(result) });
      setAnnouncement(s.announceResult);
    } catch (error) {
      if (abort.signal.aborted || isAbortError(error)) {
        setCombined(IDLE_COMBINED);
        setAnnouncement(s.announceCancelled);
      } else {
        setCombined({ status: 'error', progress: null, outputs: [], error });
        setAnnouncement(describeError(error).message);
      }
    } finally {
      if (controller.current === abort) controller.current = null;
      setRunning(false);
    }
  }

  function addFiles(files: File[]) {
    // Sizes and counts are checked against the whole queue; nothing is read.
    const kept = multiple ? items : [];
    const admitted = admit(files, {
      count: kept.length,
      bytes: kept.reduce((sum, item) => sum + item.file.size, 0),
    });
    setIntake(
      admitted.refused.length > 0 || admitted.warnings.length > 0
        ? {
            refused: admitted.refused,
            refusedCount: admitted.refusedCount,
            warnings: admitted.warnings,
          }
        : null,
    );
    if (admitted.accepted.length === 0) return;

    const incoming: QueueItem[] = admitted.accepted.map((file) => ({
      id: `file-${++sequence}`,
      file,
      status: 'idle',
      progress: null,
      outputs: [],
    }));
    setItems((current) => (multiple ? [...current, ...incoming] : incoming));
    // Files are in: fetch both the queue view and the result bar immediately.
    preloadQueue();
    preloadResultBar();
    if (combineMode) setCombined(IDLE_COMBINED);
    if (!multiple) abortDescribeTasks(describeQueue.current, describeActive.current);
    if (describe) {
      for (const item of incoming) {
        describeQueue.current.push({
          id: item.id,
          file: item.file,
          controller: new AbortController(),
          describe,
        });
      }
      pumpDescribes();
    }
    if (autoRun) {
      setStartedWithFocus(false);
      void runEach(incoming);
    }
  }

  function remove(id: string) {
    cancelDescribe(id);
    setItems((current) => current.filter((item) => item.id !== id));
    if (combineMode) setCombined(IDLE_COMBINED);
  }

  function move(index: number, delta: -1 | 1) {
    setItems((current) => {
      const next = [...current];
      const from = next[index];
      const to = next[index + delta];
      if (!from || !to) return current;
      next[index] = to;
      next[index + delta] = from;
      return next;
    });
    setCombined(IDLE_COMBINED);
  }

  function clear() {
    abortDescribeTasks(describeQueue.current, describeActive.current);
    setItems([]);
    setCombined(IDLE_COMBINED);
    setIntake(null);
    setAnnouncement('');
    setStopped(false);
  }

  function run() {
    abortDescribeTasks(describeQueue.current, describeActive.current);
    void (combineMode ? runCombine() : runEach(items));
  }

  const hasFields = Boolean(fields && Object.keys(fields).length > 0);
  const optionsChanged = ranWith !== null && ranWith.key !== snapshot(values);
  const headlineProp = props.headline;

  return (
    <ToolLayout>
      <Dropzone
        accept={accept}
        multiple={multiple}
        onFiles={addFiles}
        onDragEnter={preloadQueue}
        title={items.length > 0 ? undefined : props.dropTitle}
        hint={props.dropHint}
        compact={items.length > 0}
        disabled={running}
      />

      {intake && intake.refused.length > 0 ? (
        <Notice tone="danger" role="alert" title={limitStrings.refusedTitle(intake.refusedCount)}>
          <ul className="flex flex-col gap-0.5">
            {intake.refused.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {intake && intake.warnings.length > 0 ? (
        <Notice tone="warn" role="status" title={limitStrings.warningTitle}>
          <ul className="flex flex-col gap-0.5">
            {intake.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Notice>
      ) : null}

      {hasFields ? (
        <Card className="py-3">
          <FieldsForm fields={definition} values={values} onChange={set} layout="row" />
        </Card>
      ) : null}

      {items.length > 0 ? (
        <Suspense fallback={null}>
          <LazyFileConverterQueue
            items={items}
            combined={combined}
            combineMode={combineMode}
            running={running}
            minFiles={minFiles}
            thumbnails={thumbnails}
            actionLabel={actionLabel}
            zipName={zipName}
            optionsChanged={optionsChanged}
            batch={batch}
            stopped={stopped}
            startedWithFocus={startedWithFocus}
            onStartedWithFocus={setStartedWithFocus}
            onClear={clear}
            onMove={move}
            onRemove={remove}
            onRetryItem={(item) => void runEach([item])}
            onRun={run}
            onCancel={() => controller.current?.abort()}
            computeHeadline={
              headlineProp
                ? (inputs, outputs) =>
                    headlineProp({
                      inputs,
                      outputs,
                      options: ranWith?.values ?? values,
                    })
                : undefined
            }
            next={runtime?.next}
          />
        </Suspense>
      ) : null}

      <p role="status" className="sr-only">
        {announcement}
      </p>
    </ToolLayout>
  );
}
