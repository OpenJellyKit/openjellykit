'use client';

import { Sheet, Sparkles, X } from 'lucide-react';
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import {
  Card,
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
import { sheetReadout, type WorkbookPreview } from './logic';
import { fields } from './options';
import { s } from './strings';
import type { PreviewOutcome, ViewerWorkerApi } from './viewer.worker';

/*
 * No shell shows one result in several tabs, so this viewer is composed from the kit. It does
 * for itself what a shell would: options through useFieldValues, the limits in meta.ts through
 * useInputLimits, the file types from the runtime. The workbook is read in a worker; changing
 * sheets only redraws what was already read.
 */

const worker = createWorkerClient<ViewerWorkerApi>(
  () => new Worker(new URL('./viewer.worker.ts', import.meta.url), { type: 'module' }),
);

type Source = { kind: 'file'; file: File } | { kind: 'sample' };

export default function ExcelViewer() {
  const { values, set } = useFieldValues(fields);
  const { checkFile, warnFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [source, setSource] = useState<Source | null>(null);
  const [refusal, setRefusal] = useState<ToolError | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const baseId = useId();

  const job = useMemo(() => (source ? { source, values: values.values } : null), [source, values]);
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal): Promise<WorkbookPreview | null> => {
      if (!current) return null;
      const result = await worker.run<PreviewOutcome>(
        (api) =>
          current.source.kind === 'file'
            ? api.preview(current.source.file, current.values)
            : api.sample(current.values),
        signal,
      );
      // The preview is all the page needs; the worker would otherwise keep the workbook.
      worker.terminate();
      if (!result.ok) throw new ToolError(result.message, { detail: result.detail });
      return result.book;
    },
    0,
  );

  function open(files: File[]) {
    const file = files[0];
    if (!file) return;
    const tooLarge = checkFile(file);
    setRefusal(tooLarge);
    if (tooLarge) return;
    setWarning(warnFile(file));
    setActive(0);
    setSource({ kind: 'file', file });
  }

  const book = outcome?.ok ? outcome.value : null;
  const sheets = source && book ? book.sheets : [];
  const current = Math.min(active, Math.max(0, sheets.length - 1));

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = sheets.length - 1;
    const next =
      event.key === 'ArrowRight'
        ? index === last
          ? 0
          : index + 1
        : event.key === 'ArrowLeft'
          ? index === 0
            ? last
            : index - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  }

  const tabId = (index: number) => `${baseId}-tab-${index}`;
  const panelId = `${baseId}-panel`;

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex items-center gap-0.5">
          <IconButton
            label={s.loadSample}
            icon={<Sparkles aria-hidden="true" />}
            onClick={() => {
              setRefusal(null);
              setWarning(null);
              setActive(0);
              setSource({ kind: 'sample' });
            }}
          />
          <IconButton
            label={s.clear}
            icon={<X aria-hidden="true" />}
            disabled={!source}
            onClick={() => {
              setSource(null);
              setRefusal(null);
              setWarning(null);
            }}
          />
        </div>
      </Card>

      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        onFiles={open}
        title={s.dropTitle}
        hint={s.dropHint}
        compact={Boolean(source)}
      />

      {refusal ? <ErrorNotice error={refusal} /> : null}
      {warning && source?.kind === 'file' ? <Notice tone="warn">{warning}</Notice> : null}

      <Pane title={s.sheets}>
        {source && pending ? (
          <div className="mb-4">
            <ProgressBar label={s.reading} />
          </div>
        ) : null}
        {!source ? (
          <EmptyState icon={<Sheet aria-hidden="true" />} title={s.nothingOpen}>
            {s.nothingOpenHint}
          </EmptyState>
        ) : outcome && !outcome.ok && !pending ? (
          <ErrorNotice error={outcome.error} />
        ) : book && !pending ? (
          <div className="flex flex-col gap-4">
            <div
              role="tablist"
              aria-label={s.sheets}
              className="flex scrollbar-slim gap-1 overflow-x-auto border-b border-line pb-px"
            >
              {sheets.map((sheet, index) => (
                <button
                  key={`${index}-${sheet.name}`}
                  ref={(element) => {
                    tabs.current[index] = element;
                  }}
                  id={tabId(index)}
                  type="button"
                  role="tab"
                  aria-selected={index === current}
                  aria-controls={panelId}
                  tabIndex={index === current ? 0 : -1}
                  onClick={() => setActive(index)}
                  onKeyDown={(event) => onTabKey(event, index)}
                  className={
                    index === current
                      ? '-mb-px min-h-9 shrink-0 rounded-t-md border border-line border-b-surface bg-surface px-3 text-sm font-medium whitespace-nowrap text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent'
                      : 'min-h-9 shrink-0 rounded-t-md px-3 text-sm whitespace-nowrap text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent'
                  }
                >
                  {sheet.hidden ? s.hiddenTab(sheet.name) : sheet.name}
                </button>
              ))}
            </div>
            <div role="tabpanel" id={panelId} aria-labelledby={tabId(current)}>
              <Readout data={sheetReadout(book, current)} />
            </div>
          </div>
        ) : null}
      </Pane>
    </ToolLayout>
  );
}
