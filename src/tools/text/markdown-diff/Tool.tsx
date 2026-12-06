'use client';

import { ArrowLeftRight, Eraser, FolderOpen, GitCompareArrows, Sparkles } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { ToolError } from '@/lib/errors';
import { readText } from '@/lib/files';
import { createWorkerClient } from '@/lib/worker';
import {
  Card,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  SafeHtml,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
  useToolRuntime,
} from '@/ui';
import type { DiffWorkerApi } from './diff.worker';
import type { MarkdownDiff } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * Two inputs and an HTML result fit none of the shells, so this is composed
 * from the kit, like text/text-diff. The comparison runs in a worker: its cost
 * depends on how different the documents are, not only on their length.
 */

const worker = createWorkerClient<DiffWorkerApi>(
  () => new Worker(new URL('./diff.worker.ts', import.meta.url), { type: 'module' }),
);

const SLOW_AFTER_MS = 400;

type Side = 'original' | 'changed';

export default function MarkdownDiff() {
  const { values, set } = useFieldValues(fields);
  const { checkText, checkTextFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [refusal, setRefusal] = useState<ToolError | null>(null);
  const [original, setOriginal] = useState('');
  const [changed, setChanged] = useState('');
  const [slow, setSlow] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const opening = useRef<Side>('original');

  const job = useMemo(() => ({ original, changed, values }), [original, changed, values]);
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal) => {
      const announce = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
      try {
        if (!current.original && !current.changed) return null;
        return await worker.run<MarkdownDiff>(
          (api) => api.compareMarkdown(current.original, current.changed, current.values),
          signal,
        );
      } finally {
        clearTimeout(announce);
        if (!signal.aborted) setSlow(false);
      }
    },
    250,
  );

  const hasInput = Boolean(original || changed);
  const setters: Record<Side, (value: string) => void> = {
    original: setOriginal,
    changed: setChanged,
  };

  function take(next: string, side: Side) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) setters[side](next);
  }

  async function open(files: readonly File[]) {
    const file = files[0];
    if (!file) return;
    const tooLarge = checkTextFile(file);
    setRefusal(tooLarge);
    if (!tooLarge) take(await readText(file), opening.current);
  }

  function pickFile(side: Side) {
    opening.current = side;
    fileInput.current?.click();
  }

  const result = outcome?.ok ? outcome.value : null;

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex items-center gap-0.5">
          <IconButton
            label={s.loadSample}
            icon={<Sparkles aria-hidden="true" />}
            onClick={() => {
              setOriginal(s.sampleOriginal);
              setChanged(s.sampleChanged);
              setRefusal(null);
            }}
          />
          <IconButton
            label={s.swap}
            icon={<ArrowLeftRight aria-hidden="true" />}
            disabled={!hasInput}
            onClick={() => {
              setOriginal(changed);
              setChanged(original);
              setRefusal(null);
            }}
          />
          <IconButton
            label={s.clear}
            icon={<Eraser aria-hidden="true" />}
            disabled={!hasInput}
            onClick={() => {
              setOriginal('');
              setChanged('');
              setRefusal(null);
            }}
          />
          <input
            ref={fileInput}
            type="file"
            accept={runtime?.files?.accept.join(',')}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = '';
              void open(files);
            }}
          />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane
          title={s.original}
          flush
          className="min-w-0"
          actions={
            <IconButton
              label={s.openOriginal}
              icon={<FolderOpen aria-hidden="true" />}
              size="sm"
              onClick={() => pickFile('original')}
            />
          }
        >
          <TextArea
            label={s.originalText}
            hideLabel
            bare
            value={original}
            onChange={(next) => take(next, 'original')}
            placeholder={s.pasteOriginal}
            className="h-56 lg:h-72"
          />
        </Pane>
        <Pane
          title={s.changed}
          flush
          className="min-w-0"
          actions={
            <IconButton
              label={s.openChanged}
              icon={<FolderOpen aria-hidden="true" />}
              size="sm"
              onClick={() => pickFile('changed')}
            />
          }
        >
          <TextArea
            label={s.changedText}
            hideLabel
            bare
            value={changed}
            onChange={(next) => take(next, 'changed')}
            placeholder={s.pasteChanged}
            className="h-56 lg:h-72"
          />
        </Pane>
      </div>

      {refusal ? <ErrorNotice error={refusal} /> : null}

      <Pane title={s.differences} className="min-w-0">
        {slow && pending && hasInput ? (
          <div className="mb-4">
            <ProgressBar label={s.comparing} />
          </div>
        ) : null}
        {outcome && !outcome.ok ? (
          <ErrorNotice error={outcome.error} />
        ) : result && hasInput && result.kind === 'source' ? (
          <Readout data={result.readout} />
        ) : result && hasInput && result.kind === 'rendered' ? (
          <div className="flex flex-col gap-3">
            <Notice tone={result.result.summary.tone} role="status">
              {result.result.summary.text}
            </Notice>
            {result.result.added + result.result.removed > 0 ? (
              <p className="text-sm text-ink-soft">{s.renderedNote}</p>
            ) : null}
            <SafeHtml
              html={result.result.html}
              className="min-w-0 text-[15px] leading-7 break-words text-ink [&_.md-added]:border-ok [&_.md-added]:bg-ok-soft [&_.md-change]:my-2 [&_.md-change]:block [&_.md-change]:rounded-md [&_.md-change]:border-l-4 [&_.md-change]:px-3 [&_.md-change]:py-1 [&_.md-change]:no-underline [&_.md-label]:text-2xs [&_.md-label]:font-semibold [&_.md-label]:tracking-wide [&_.md-label]:text-ink-soft [&_.md-label]:uppercase [&_.md-removed]:border-danger [&_.md-removed]:bg-danger-soft [&_.md-removed_*]:line-through [&_a]:text-accent-text [&_a]:underline [&_blockquote]:border-l-4 [&_blockquote]:border-line-strong [&_blockquote]:pl-4 [&_code]:rounded [&_code]:bg-sunken [&_code]:px-1 [&_code]:font-mono [&_code]:text-[13px] [&_h1]:my-3 [&_h1]:text-2xl [&_h1]:font-semibold [&_h2]:my-3 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:my-2 [&_h3]:text-lg [&_h3]:font-semibold [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-sunken [&_pre]:p-3 [&_table]:my-2 [&_table]:block [&_table]:overflow-x-auto [&_td]:border [&_td]:border-line [&_td]:px-3 [&_td]:py-1 [&_th]:border [&_th]:border-line [&_th]:px-3 [&_th]:py-1 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6"
            />
          </div>
        ) : (
          <EmptyState icon={<GitCompareArrows aria-hidden="true" />} title={s.nothingYet}>
            {s.nothingYetHint}
          </EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
