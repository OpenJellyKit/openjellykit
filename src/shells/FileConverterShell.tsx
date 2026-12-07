'use client';

import { ArrowDown, ArrowUp, CircleAlert, Download, FileIcon, Play, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { downloadFile, zipFiles, downloadBlob } from '@/lib/download';
import { abortError, describeError, isAbortError } from '@/lib/errors';
import type { Fields, FieldValues } from '@/lib/fields';
import type { OutputFile } from '@/lib/files';
import { formatBytes, formatChange } from '@/lib/format';
import { sizeStory } from '@/lib/result';
import { limitStrings } from '@/strings/limits';
import { s } from '@/strings/shells/file';
import {
  Button,
  Card,
  DrawnCheck,
  Dropzone,
  ErrorNotice,
  FieldsForm,
  FileName,
  IconButton,
  Notice,
  Pane,
  ProgressBar,
  LazyResultBar,
  preloadResultBar,
  type ResultBarStatus,
  toast,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useListMotion,
  useObjectUrl,
  useRunShortcut,
  useToolRuntime,
} from '@/ui';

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

type Status = 'idle' | 'working' | 'done' | 'error';

type Item = {
  id: string;
  file: File;
  status: Status;
  progress: number | null;
  label?: string;
  outputs: OutputFile[];
  error?: unknown;
  info?: string;
};

type Combined = {
  status: Status;
  progress: number | null;
  label?: string;
  outputs: OutputFile[];
  error?: unknown;
};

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
const IDLE_COMBINED: Combined = { status: 'idle', progress: null, outputs: [] };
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

/** Focus is nowhere: the element that had it has been taken off the page. */
function focusIsLost(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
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

function totalSize(files: readonly { blob: Blob }[]): number {
  return files.reduce((sum, file) => sum + file.blob.size, 0);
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

function Thumb({ blob }: { blob: Blob }) {
  const url = useObjectUrl(
    blob.type.startsWith('image/') && blob.size < 40 * 1024 * 1024 ? blob : null,
  );
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(url && failedUrl !== url);
  return (
    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-line bg-sunken text-ink-faint">
      {showImage && url ? (
        <img
          src={url}
          alt=""
          className="size-full object-cover"
          onError={() => setFailedUrl(url)}
        />
      ) : (
        <FileIcon aria-hidden="true" className="size-4" />
      )}
    </span>
  );
}

async function saveOutputs(outputs: OutputFile[], zipName: string) {
  if (outputs.length === 0) return;
  const [only] = outputs;
  if (outputs.length === 1 && only) {
    downloadFile(only);
    return;
  }
  try {
    downloadBlob(await zipFiles(outputs), zipName);
  } catch {
    toast(s.zipFailed, { tone: 'danger' });
  }
}

function OutputList({ outputs, thumbnails }: { outputs: OutputFile[]; thumbnails?: boolean }) {
  return (
    <ul className="divide-y divide-line">
      {outputs.map((output, index) => (
        <li key={`${output.name}-${index}`} className="flex items-center gap-3 px-3 py-2">
          {thumbnails ? <Thumb blob={output.blob} /> : null}
          <span className="min-w-0 flex-1">
            <FileName name={output.name} className="text-sm font-medium text-ink" />
            <span className="block font-mono text-xs text-ink-faint tabular">
              {formatBytes(output.blob.size)}
            </span>
          </span>
          <Button
            variant="ghost"
            size="sm"
            icon={<Download aria-hidden="true" />}
            aria-label={s.saveNamed(output.name)}
            onClick={() => downloadFile(output)}
          >
            {s.save}
          </Button>
        </li>
      ))}
    </ul>
  );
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
  const { fields, initialValues, actionLabel = s.action, zipName = 'files.zip' } = props;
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
  const [items, setItems] = useState<Item[]>([]);
  const [combined, setCombined] = useState<Combined>(IDLE_COMBINED);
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
  // One ref for the queue: its rows slide and fade as the list changes, and
  // the result bar finds the row with a problem through it.
  const queue = useListMotion<HTMLUListElement>();
  const runButton = useRef<HTMLButtonElement>(null);
  const hadBar = useRef(false);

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

  function update(id: string, patch: Partial<Item>) {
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

  async function runEach(targets: Item[]) {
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

    const incoming: Item[] = admitted.accepted.map((file) => ({
      id: `file-${++sequence}`,
      file,
      status: 'idle',
      progress: null,
      outputs: [],
    }));
    setItems((current) => (multiple ? [...current, ...incoming] : incoming));
    // Files are in: a result is likely, so the bar that will hold it is fetched now.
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

  function showProblem() {
    const row = queue.current?.querySelector<HTMLElement>('[data-status="error"]');
    row?.scrollIntoView({ block: 'center' });
    row?.focus({ preventScroll: true });
  }

  const allOutputs = combineMode ? combined.outputs : items.flatMap((item) => item.outputs);
  const doneItems = items.filter((item) => item.status === 'done');
  const canRun = items.length >= minFiles && !running;
  // Ctrl or Command with Enter runs the tool from anywhere in it.
  const runKeys = useRunShortcut(
    canRun
      ? () => {
          setStartedWithFocus(false);
          run();
        }
      : undefined,
  );
  const hasFields = Boolean(fields && Object.keys(fields).length > 0);

  // What the result bar says. It appears when a run starts and stays while
  // there is something to save, or a failure to explain.
  const failedCount = items.filter((item) => item.status === 'error').length;
  const waitingCount = items.filter((item) => item.status === 'idle').length;
  const optionsChanged = ranWith !== null && ranWith.key !== snapshot(values);
  const combineFailed = combineMode && combined.status === 'error';
  const showBar = running || allOutputs.length > 0 || combineFailed;
  const barStatus: ResultBarStatus = running
    ? 'working'
    : combineFailed
      ? 'failed'
      : optionsChanged
        ? 'stale'
        : combineMode
          ? 'done'
          : stopped && waitingCount > 0
            ? 'stopped'
            : failedCount > 0
              ? 'partial'
              : waitingCount > 0
                ? 'stale'
                : 'done';
  // A run that ends with nothing to show (cancelled, or every file failed)
  // takes the bar, and the Cancel button in it, away: if the keyboard was on
  // it, it goes back to the run button rather than to the page itself.
  useEffect(() => {
    const had = hadBar.current;
    hadBar.current = showBar;
    if (had && !showBar && focusIsLost()) runButton.current?.focus();
  }, [showBar]);
  const notRunYet = !combineMode && !optionsChanged && barStatus === 'stale';
  const working = items.find((item) => item.status === 'working');
  const story = sizeStory(
    doneItems.map((item) => ({
      input: item.file,
      outputs: item.outputs.map((output) => ({
        name: output.name,
        type: output.blob.type,
        size: output.blob.size,
      })),
    })),
  );
  const sizes = !story
    ? undefined
    : story.kind === 'made'
      ? s.madeFiles(story.count, formatBytes(story.after))
      : story.kind === 'sizes'
        ? s.sizeFromTo(formatBytes(story.before), formatBytes(story.after))
        : s.sizeChanged(formatBytes(story.before), formatBytes(story.after), story.percent);

  // The shell's own words for what was made, and the tool's in their place
  // where it has better ones for a run that finished whole.
  const isStopped = !combineMode && stopped && waitingCount > 0;
  const isPartial = !combineMode && !isStopped && failedCount > 0;
  const ownHeadline = combineMode
    ? s.madeFrom(combined.outputs.length, items.length)
    : isStopped
      ? s.stopped(doneItems.length, items.length)
      : isPartial
        ? s.partlyDone(doneItems.length, items.length)
        : s.filesDone(doneItems.length);
  const ownDetail = combineMode
    ? combined.outputs.length > 1
      ? formatBytes(totalSize(combined.outputs))
      : undefined
    : isPartial
      ? s.failedCount(failedCount)
      : sizes;
  const wholeRun = combineMode || (!isStopped && !isPartial);
  const told =
    props.headline && allOutputs.length > 0 && wholeRun && (barStatus === 'done' || optionsChanged)
      ? props.headline({
          inputs: (combineMode ? items : doneItems).map((item) => item.file),
          outputs: allOutputs,
          options: ranWith?.values ?? values,
        })
      : null;
  const toldHeadline = typeof told === 'string' ? told : told?.headline;
  const headline = toldHeadline || ownHeadline;
  // A tool that words only the headline keeps the shell's account of the sizes.
  const toldDetail = typeof told === 'object' ? told?.detail : undefined;
  const detail = toldHeadline && toldDetail !== undefined ? toldDetail : ownDetail;

  return (
    <ToolLayout>
      <Dropzone
        accept={accept}
        multiple={multiple}
        onFiles={addFiles}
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
        <Pane
          title={combineMode ? s.filesInOrderTitle(items.length) : s.filesTitle(items.length)}
          flush
          actions={
            <Button
              variant="ghost"
              size="sm"
              icon={<Trash2 aria-hidden="true" />}
              disabled={running}
              onClick={clear}
            >
              {s.clear}
            </Button>
          }
        >
          <ul ref={queue} className="divide-y divide-line">
            {items.map((item, index) => {
              const outputSize = totalSize(item.outputs);
              return (
                <li
                  key={item.id}
                  data-row={item.id}
                  className="flex animate-row-in flex-col gap-2 bg-surface px-3 py-2.5"
                  data-status={item.status}
                  // "Show the problem" in the result bar moves focus here.
                  tabIndex={item.status === 'error' ? -1 : undefined}
                >
                  <div className="flex items-center gap-3">
                    {thumbnails ? <Thumb blob={item.outputs[0]?.blob ?? item.file} /> : null}
                    <div className="min-w-0 flex-1">
                      <FileName name={item.file.name} className="text-sm font-medium text-ink" />
                      <p className="flex flex-wrap gap-x-2 font-mono text-xs text-ink-faint tabular">
                        <span>{formatBytes(item.file.size)}</span>
                        {item.info ? <span>{item.info}</span> : null}
                        {item.status === 'done' ? (
                          <span className="text-ink-soft">
                            {s.itemResult(
                              formatBytes(outputSize),
                              item.outputs.length,
                              formatChange(item.file.size, outputSize),
                            )}
                          </span>
                        ) : null}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5">
                      {item.status === 'done' ? (
                        <>
                          <DrawnCheck className="mr-1 text-ok" />
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<Download aria-hidden="true" />}
                            aria-label={
                              item.outputs.length > 1
                                ? s.saveAsZip(item.outputs.length, item.file.name)
                                : s.saveNamed(item.outputs[0]?.name ?? item.file.name)
                            }
                            onClick={() =>
                              saveOutputs(
                                item.outputs,
                                `${item.file.name.replace(/\.[^.]+$/, '')}.zip`,
                              )
                            }
                          >
                            {s.save}
                          </Button>
                        </>
                      ) : null}
                      {item.status === 'error' ? (
                        <CircleAlert aria-hidden="true" className="mr-1 size-4 text-danger" />
                      ) : null}
                      {combineMode ? (
                        <>
                          <IconButton
                            label={s.moveUp(item.file.name)}
                            icon={<ArrowUp aria-hidden="true" />}
                            disabled={running || index === 0}
                            onClick={() => move(index, -1)}
                          />
                          <IconButton
                            label={s.moveDown(item.file.name)}
                            icon={<ArrowDown aria-hidden="true" />}
                            disabled={running || index === items.length - 1}
                            onClick={() => move(index, 1)}
                          />
                        </>
                      ) : null}
                      <IconButton
                        label={s.remove(item.file.name)}
                        icon={<X aria-hidden="true" />}
                        disabled={running}
                        onClick={() => remove(item.id)}
                      />
                    </div>
                  </div>

                  {item.status === 'working' ? (
                    <div className="flex items-center gap-3">
                      <ProgressBar value={item.progress} label={s.progressFor(item.file.name)} />
                      <span className="shrink-0 text-xs text-ink-faint">
                        {item.label ?? s.working}
                      </span>
                    </div>
                  ) : null}
                  {item.status === 'error' ? (
                    <ErrorNotice
                      error={item.error}
                      onRetry={running ? undefined : () => void runEach([item])}
                    />
                  ) : null}
                  {item.status === 'done' && item.outputs.length > 1 ? (
                    <details className="rounded-md border border-line">
                      <summary className="px-3 py-1.5 text-[13px] font-medium text-ink-soft hover:text-ink">
                        {s.showFiles(item.outputs.length)}
                      </summary>
                      <div className="border-t border-line">
                        <OutputList outputs={item.outputs} thumbnails={thumbnails} />
                      </div>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Pane>
      ) : null}

      {items.length > 0 && !showBar ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            ref={runButton}
            variant="primary"
            size="lg"
            icon={<Play aria-hidden="true" />}
            disabled={!canRun}
            aria-keyshortcuts="Control+Enter Meta+Enter"
            title={runKeys ? s.withShortcut(actionLabel, runKeys) : undefined}
            onClick={(event) => {
              // The button goes away while the work runs: if the keyboard was
              // on it, the result bar takes the focus over.
              setStartedWithFocus(document.activeElement === event.currentTarget);
              run();
            }}
          >
            {actionLabel}
          </Button>
          {combineMode && items.length < minFiles ? (
            <p className="text-[13px] text-ink-faint">{s.needMore(minFiles)}</p>
          ) : null}
        </div>
      ) : null}

      {showBar ? (
        <LazyResultBar
          region
          status={barStatus}
          headline={headline}
          detail={detail}
          outputs={allOutputs}
          zipName={zipName}
          listed={!combineMode}
          progress={
            combineMode
              ? combined.progress
              : batch && batch.of > 1
                ? (batch.at - 1 + (working?.progress ?? 0)) / batch.of
                : (working?.progress ?? null)
          }
          progressLabel={
            combineMode
              ? (combined.label ?? s.working)
              : batch && batch.of > 1
                ? s.workingOn(batch.at, batch.of)
                : (working?.label ?? s.working)
          }
          onCancel={() => controller.current?.abort()}
          error={combined.error}
          onRunAgain={canRun ? run : undefined}
          runAgainLabel={notRunYet ? actionLabel : s.again(actionLabel)}
          runShortcut={runKeys}
          staleNote={notRunYet ? s.notRunYet(waitingCount) : undefined}
          onShowProblem={showProblem}
          takeFocus={startedWithFocus}
          next={runtime?.next}
        >
          {combineMode && combined.outputs.length > 1 ? (
            <OutputList outputs={combined.outputs} thumbnails={thumbnails} />
          ) : null}
        </LazyResultBar>
      ) : null}

      <p role="status" className="sr-only">
        {announcement}
      </p>
    </ToolLayout>
  );
}
