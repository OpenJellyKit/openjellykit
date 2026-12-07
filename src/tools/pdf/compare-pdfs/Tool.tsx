'use client';

import { ArrowLeftRight, Eraser, GitCompareArrows, Sparkles } from 'lucide-react';
import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react';
import { ToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import {
  Button,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FileName,
  Notice,
  Pane,
  ProgressBar,
  Spinner,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolFileTarget,
  useToolRuntime,
} from '@/ui';
import { PasswordPrompt, usePdfFile, type OpenedPdf } from '@/ui/pdf-stage';
import { fields } from './options';
import { s } from './strings';

/*
 * Two files in, a comparison out: no shell has two inputs, so this is composed
 * from the kit. What is here is only the two places a PDF goes. The comparison
 * itself (drawing pages, the pixel and text workers, the views) loads once both
 * PDFs are open, so the page arrives light.
 */

const Workbench = lazy(() => import('./Workbench'));

type Side = 'a' | 'b';
/** A chosen file with a number of its own, so it keeps its opened document when the sides swap. */
type Entry = { id: number; file: File };
type Slots = Record<Side, Entry | null>;

const WORDS = {
  a: { title: s.slotA, drop: s.dropA, replace: s.replaceA, remove: s.removeA },
  b: { title: s.slotB, drop: s.dropB, replace: s.replaceB, remove: s.removeB },
};

function Slot({
  side,
  entry,
  accept,
  warning,
  onFiles,
  onRemove,
  onOpened,
}: {
  side: Side;
  entry: Entry | null;
  accept: readonly string[] | undefined;
  warning: string | null;
  onFiles: (files: File[]) => void;
  onRemove: () => void;
  onOpened: (id: number, opened: OpenedPdf | null) => void;
}) {
  const words = WORDS[side];
  return (
    <Pane title={words.title} className="min-w-0">
      {entry ? (
        <Loaded
          entry={entry}
          accept={accept}
          warning={warning}
          replaceLabel={words.replace}
          removeLabel={words.remove}
          onFiles={onFiles}
          onRemove={onRemove}
          onOpened={onOpened}
        />
      ) : (
        <Dropzone multiple accept={accept} title={words.drop} hint={s.dropHint} onFiles={onFiles} />
      )}
    </Pane>
  );
}

function Loaded({
  entry,
  accept,
  warning,
  replaceLabel,
  removeLabel,
  onFiles,
  onRemove,
  onOpened,
}: {
  entry: Entry;
  accept: readonly string[] | undefined;
  warning: string | null;
  replaceLabel: string;
  removeLabel: string;
  onFiles: (files: File[]) => void;
  onRemove: () => void;
  onOpened: (id: number, opened: OpenedPdf | null) => void;
}) {
  const { state, unlock } = usePdfFile(entry.file);
  const picker = useRef<HTMLInputElement>(null);
  const report = useEffectEvent(onOpened);

  // The open document belongs to this slot: it is handed up while it is readable and taken back
  // the moment it is not, so the comparison never draws from a document that was let go.
  useEffect(() => {
    if (state.status !== 'ready') return;
    report(entry.id, state);
    return () => report(entry.id, null);
  }, [entry.id, state]);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
          <FileName name={entry.file.name} className="text-sm font-medium text-ink" />
          <p className="flex items-center gap-2 font-mono text-2xs text-ink-faint tabular">
            {state.status === 'ready' ? (
              s.fileFacts(state.pageCount, formatBytes(entry.file.size))
            ) : state.status === 'opening' ? (
              <>
                <Spinner />
                {s.opening}
              </>
            ) : (
              formatBytes(entry.file.size)
            )}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <input
            ref={picker}
            type="file"
            hidden
            accept={accept && accept.length > 0 ? accept.join(',') : undefined}
            onChange={(event) => {
              onFiles([...(event.target.files ?? [])].slice(0, 1));
              // Allow choosing the same file again.
              event.target.value = '';
            }}
          />
          <Button size="sm" aria-label={replaceLabel} onClick={() => picker.current?.click()}>
            {s.replace}
          </Button>
          <Button size="sm" variant="ghost" aria-label={removeLabel} onClick={onRemove}>
            {s.remove}
          </Button>
        </div>
      </div>
      {state.status === 'locked' ? (
        <PasswordPrompt
          name={entry.file.name}
          note={s.passwordNote}
          wrongPassword={state.wrongPassword}
          trying={state.trying}
          onSubmit={unlock}
        />
      ) : null}
      {state.status === 'failed' ? <ErrorNotice error={state.error} /> : null}
      {warning ? <Notice tone="warn">{warning}</Notice> : null}
    </div>
  );
}

export default function ComparePdfs() {
  const { checkFile, warnFile } = useInputLimits();
  const runtime = useToolRuntime();
  // Kept here, above the comparison, so a swap or a replaced file leaves the chosen views alone.
  const { values, set } = useFieldValues(fields);
  const [slots, setSlots] = useState<Slots>({ a: null, b: null });
  const [opened, setOpened] = useState<Readonly<Record<number, OpenedPdf>>>({});
  const [refusal, setRefusal] = useState<unknown>(null);
  const [making, setMaking] = useState(false);
  const ids = useRef(0);

  /** One file goes to `side`; two fill both, the first as the original. */
  function take(side: Side, files: File[]) {
    const picked = files.slice(0, 2);
    for (const file of picked) {
      const tooLarge = checkFile(file);
      if (tooLarge) {
        setRefusal(tooLarge);
        return;
      }
    }
    setRefusal(null);
    const entries = picked.map((file) => ({ id: (ids.current += 1), file }));
    const [first, second] = entries;
    if (first && second) setSlots({ a: first, b: second });
    else if (first) setSlots((current) => ({ ...current, [side]: first }));
  }

  function noteOpened(id: number, document: OpenedPdf | null) {
    setOpened((current) => {
      if (document) return { ...current, [id]: document };
      if (!(id in current)) return current;
      const rest = { ...current };
      delete rest[id];
      return rest;
    });
  }

  async function loadSample() {
    setMaking(true);
    try {
      const { samplePair } = await import('./sample');
      take('a', await samplePair());
    } catch (cause) {
      setRefusal(new ToolError(s.sampleFailed, { cause }));
    } finally {
      setMaking(false);
    }
  }

  const accept = runtime?.files?.accept;
  const full = Boolean(slots.a && slots.b);
  // With both places taken there is no drop area left, so the page itself takes files: a pair
  // replaces both, and one more PDF is a newer revision to hold against the same original.
  useToolFileTarget({
    accept,
    multiple: true,
    disabled: !full,
    receive: (files) => take('b', files),
  });

  const a = slots.a ? opened[slots.a.id] : undefined;
  const b = slots.b ? opened[slots.b.id] : undefined;
  const any = Boolean(slots.a || slots.b);

  return (
    <ToolLayout>
      <div className="grid gap-4 sm:grid-cols-2">
        {(['a', 'b'] as const).map((side) => {
          const entry = slots[side];
          return (
            // Keyed by the file, not the side: swapping moves each opened document with its file.
            <Slot
              key={entry ? entry.id : side}
              side={side}
              entry={entry}
              accept={accept}
              warning={entry ? warnFile(entry.file) : null}
              onFiles={(files) => take(side, files)}
              onRemove={() => setSlots((current) => ({ ...current, [side]: null }))}
              onOpened={noteOpened}
            />
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          icon={<ArrowLeftRight aria-hidden="true" />}
          disabled={!any}
          onClick={() => setSlots((current) => ({ a: current.b, b: current.a }))}
        >
          {s.swap}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={<Eraser aria-hidden="true" />}
          disabled={!any}
          onClick={() => {
            setSlots({ a: null, b: null });
            setRefusal(null);
          }}
        >
          {s.clearBoth}
        </Button>
        {full ? null : (
          <Button
            size="sm"
            variant="ghost"
            icon={making ? <Spinner /> : <Sparkles aria-hidden="true" />}
            disabled={making}
            onClick={() => void loadSample()}
          >
            {s.trySample}
          </Button>
        )}
      </div>

      {refusal ? <ErrorNotice error={refusal} /> : null}

      {slots.a && slots.b && a && b ? (
        <Suspense fallback={<ProgressBar value={null} label={s.loadingWorkbench} />}>
          <Workbench key={`${slots.a.id}:${slots.b.id}`} a={a} b={b} values={values} set={set} />
        </Suspense>
      ) : full ? null : (
        <EmptyState icon={<GitCompareArrows aria-hidden="true" />} title={s.emptyTitle}>
          {slots.a ? s.oneMoreB : slots.b ? s.oneMoreA : s.emptyText}
        </EmptyState>
      )}
    </ToolLayout>
  );
}
