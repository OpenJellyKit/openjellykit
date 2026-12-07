'use client';

import { ArrowDown, ArrowUp, CircleAlert, Download, FileIcon, Play, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { downloadBlob, downloadFile, zipFiles } from '@/lib/download';
import type { OutputFile } from '@/lib/files';
import { formatBytes, formatChange } from '@/lib/format';
import { sizeStory } from '@/lib/result';
import { s } from '@/strings/shells/file';
import {
  Button,
  DrawnCheck,
  ErrorNotice,
  FileName,
  IconButton,
  LazyResultBar,
  Pane,
  ProgressBar,
  toast,
  useListMotion,
  useObjectUrl,
  useRunShortcut,
  type NextTool,
  type ResultBarStatus,
} from '@/ui';
import type { FileHeadline } from './FileConverterShell';

export type QueueItemStatus = 'idle' | 'working' | 'done' | 'error';

export type QueueItem = {
  id: string;
  file: File;
  status: QueueItemStatus;
  progress: number | null;
  label?: string;
  outputs: OutputFile[];
  error?: unknown;
  info?: string;
};

export type CombinedState = {
  status: QueueItemStatus;
  progress: number | null;
  label?: string;
  outputs: OutputFile[];
  error?: unknown;
};

export type FileConverterQueueProps = {
  items: QueueItem[];
  combined: CombinedState;
  combineMode: boolean;
  running: boolean;
  minFiles: number;
  thumbnails?: boolean;
  actionLabel?: string;
  zipName: string;
  optionsChanged: boolean;
  batch: { at: number; of: number } | null;
  stopped: boolean;
  startedWithFocus: boolean;
  onStartedWithFocus: (focused: boolean) => void;
  onClear: () => void;
  onMove: (index: number, delta: -1 | 1) => void;
  onRemove: (id: string) => void;
  onRetryItem: (item: QueueItem) => void;
  onRun: () => void;
  onCancel: () => void;
  computeHeadline?: (
    inputs: readonly File[],
    outputs: readonly OutputFile[],
  ) => FileHeadline | null | undefined;
  next?: readonly NextTool[];
};

/** Focus is nowhere: the element that had it has been taken off the page. */
function focusIsLost(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

function totalSize(files: readonly { blob: Blob }[]): number {
  return files.reduce((sum, file) => sum + file.blob.size, 0);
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

export default function FileConverterQueue({
  items,
  combined,
  combineMode,
  running,
  minFiles,
  thumbnails,
  actionLabel = s.action,
  zipName,
  optionsChanged,
  batch,
  stopped,
  startedWithFocus,
  onStartedWithFocus,
  onClear,
  onMove,
  onRemove,
  onRetryItem,
  onRun,
  onCancel,
  computeHeadline,
  next,
}: FileConverterQueueProps) {
  // One ref for the queue: its rows slide and fade as the list changes, and
  // the result bar finds the row with a problem through it.
  const queue = useListMotion<HTMLUListElement>();
  const runButton = useRef<HTMLButtonElement>(null);
  const hadBar = useRef(false);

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
          onStartedWithFocus(false);
          onRun();
        }
      : undefined,
  );

  // What the result bar says. It appears when a run starts and stays while
  // there is something to save, or a failure to explain.
  const failedCount = items.filter((item) => item.status === 'error').length;
  const waitingCount = items.filter((item) => item.status === 'idle').length;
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
    computeHeadline && allOutputs.length > 0 && wholeRun && (barStatus === 'done' || optionsChanged)
      ? computeHeadline(
          (combineMode ? items : doneItems).map((item) => item.file),
          allOutputs,
        )
      : null;
  const toldHeadline = typeof told === 'string' ? told : told?.headline;
  const headline = toldHeadline || ownHeadline;
  // A tool that words only the headline keeps the shell's account of the sizes.
  const toldDetail = typeof told === 'object' ? told?.detail : undefined;
  const detail = toldHeadline && toldDetail !== undefined ? toldDetail : ownDetail;

  return (
    <>
      <Pane
        title={combineMode ? s.filesInOrderTitle(items.length) : s.filesTitle(items.length)}
        flush
        actions={
          <Button
            variant="ghost"
            size="sm"
            icon={<Trash2 aria-hidden="true" />}
            disabled={running}
            onClick={onClear}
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
                          onClick={() => onMove(index, -1)}
                        />
                        <IconButton
                          label={s.moveDown(item.file.name)}
                          icon={<ArrowDown aria-hidden="true" />}
                          disabled={running || index === items.length - 1}
                          onClick={() => onMove(index, 1)}
                        />
                      </>
                    ) : null}
                    <IconButton
                      label={s.remove(item.file.name)}
                      icon={<X aria-hidden="true" />}
                      disabled={running}
                      onClick={() => onRemove(item.id)}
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
                    onRetry={running ? undefined : () => onRetryItem(item)}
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

      {!showBar ? (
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
              onStartedWithFocus(document.activeElement === event.currentTarget);
              onRun();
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
          onCancel={onCancel}
          error={combined.error}
          onRunAgain={canRun ? onRun : undefined}
          runAgainLabel={notRunYet ? actionLabel : s.again(actionLabel)}
          runShortcut={runKeys}
          staleNote={notRunYet ? s.notRunYet(waitingCount) : undefined}
          onShowProblem={showProblem}
          takeFocus={startedWithFocus}
          next={next}
        >
          {combineMode && combined.outputs.length > 1 ? (
            <OutputList outputs={combined.outputs} thumbnails={thumbnails} />
          ) : null}
        </LazyResultBar>
      ) : null}
    </>
  );
}
