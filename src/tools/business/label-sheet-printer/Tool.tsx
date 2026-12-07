'use client';

import { Eraser, FileText, Sparkles, Tags } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { readText } from '@/lib/files';
import { code } from '@/lib/strings';
import { createWorkerClient, workerCallback } from '@/lib/worker';
import {
  Button,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  ProgressBar,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
  useToolRuntime,
} from '@/ui';
import type { LabelsWorkerApi } from './labels.worker';
import { layoutLabels, readLabels, sheetCount, withCopies, type Measure } from './logic';
import { fields, type Options } from './options';
import type { LabelPdf } from './pdf';
import { s } from './strings';

/*
 * A text area, the options and a result with a preview of the first sheet: no shell has that
 * shape. The preview is laid out here with the browser's Arial (the same widths as the PDF's
 * Liberation Sans); the PDF is written in a worker.
 */

const worker = createWorkerClient<LabelsWorkerApi>(
  () => new Worker(new URL('./labels.worker.ts', import.meta.url), { type: 'module' }),
);

const FONT = code`Arial, "Liberation Sans", Helvetica, sans-serif`;

let measuring: CanvasRenderingContext2D | null | undefined;
const measure: Measure = (text, size) => {
  if (measuring === undefined) measuring = document.createElement('canvas').getContext('2d');
  if (!measuring) return [...text].length * size * 0.5;
  measuring.font = code`${size}px ${FONT}`;
  return measuring.measureText(text).width;
};

type Inputs = { text: string; values: Options };
type Built = LabelPdf & { inputs: Inputs };
type Job =
  | { state: 'idle' }
  | { state: 'running'; progress: number | null }
  | { state: 'done'; built: Built }
  | { state: 'error'; error: unknown };

async function previewOf({ text, values }: Inputs) {
  if (text.trim() === '') return null;
  const labels = withCopies(await readLabels(text, values), values);
  const layout = layoutLabels(labels, values, measure, 1);
  return { layout, sheets: sheetCount(labels.length, values, layout.geometry.perSheet) };
}

export default function LabelSheetPrinter() {
  const { values, set, patch } = useFieldValues(fields);
  const { checkText, checkTextFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [text, setText] = useState('');
  const [refusal, setRefusal] = useState<unknown>(null);
  const [job, setJob] = useState<Job>({ state: 'idle' });
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
      controller.current = null;
    };
  }, []);

  const inputs = useMemo(() => ({ text, values }), [text, values]);
  const preview = useLiveResult(inputs, previewOf, 250);

  function takeText(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) setText(next);
  }

  async function openFile(files: File[]) {
    const file = files[0];
    if (!file) return;
    const tooLarge = checkTextFile(file);
    setRefusal(tooLarge);
    if (tooLarge) return;
    const content = await readText(file);
    if (!mounted.current) return;
    takeText(content);
  }

  function loadSample() {
    patch({ source: 'csv', header: true, layout: s.sampleLayout });
    takeText(s.sampleCsv);
  }

  async function make() {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const startedWith = inputs;
    setJob({ state: 'running', progress: null });
    try {
      const result = await worker.run(
        (api) =>
          api.make(
            text,
            values,
            workerCallback((fraction: number) => {
              if (controller.current !== abort || abort.signal.aborted || !mounted.current) return;
              setJob((current) =>
                current.state === 'running' ? { state: 'running', progress: fraction } : current,
              );
            }),
          ),
        abort.signal,
      );
      if (abort.signal.aborted || !mounted.current) return;
      setJob({ state: 'done', built: { ...result, inputs: startedWith } });
    } catch (error) {
      if (!mounted.current) return;
      if (abort.signal.aborted || isAbortError(error)) {
        if (controller.current === abort) setJob({ state: 'idle' });
        return;
      }
      setJob({ state: 'error', error });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }

  const running = job.state === 'running';
  const built = job.state === 'done' ? job.built : null;
  const outcome = preview.outcome;
  const shown = outcome?.ok ? outcome.value : null;
  const sheet = shown?.layout.pages[0];
  const geometry = shown?.layout.geometry;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.input}
            flush
            footer={values.source === 'csv' ? s.inputHelpCsv : s.inputHelpBlocks}
            actions={
              <div className="flex items-center gap-0.5">
                <IconButton
                  label={s.loadSample}
                  icon={<Sparkles aria-hidden="true" />}
                  onClick={loadSample}
                />
                <IconButton
                  label={s.clear}
                  icon={<Eraser aria-hidden="true" />}
                  disabled={text === ''}
                  onClick={() => takeText('')}
                />
              </div>
            }
          >
            <TextArea
              label={s.input}
              hideLabel
              bare
              mono={values.source === 'csv'}
              value={text}
              onChange={takeText}
              placeholder={values.source === 'csv' ? s.placeholderCsv : s.placeholderBlocks}
              className="h-72"
            />
          </Pane>
          <Dropzone
            compact
            paste={false}
            multiple={false}
            accept={runtime?.files?.accept}
            title={s.openFile}
            hint={s.openFileHint}
            onFiles={(files) => void openFile(files)}
          />
          {refusal ? <ErrorNotice error={refusal} /> : null}
          <Pane title={s.options}>
            <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
          </Pane>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.result}
            actions={
              built ? (
                <DownloadButton
                  label={s.download}
                  variant="primary"
                  filename={code`labels.pdf`}
                  content={() =>
                    new Blob([built.bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })
                  }
                />
              ) : null
            }
          >
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant={built ? 'secondary' : 'primary'}
                  icon={<FileText aria-hidden="true" />}
                  disabled={running || text.trim() === ''}
                  onClick={() => void make()}
                >
                  {s.makePdf}
                </Button>
                {running ? (
                  <Button variant="ghost" onClick={() => controller.current?.abort()}>
                    {s.cancel}
                  </Button>
                ) : null}
              </div>
              {job.state === 'running' ? (
                <ProgressBar value={job.progress} label={s.making} />
              ) : null}
              {job.state === 'error' ? <ErrorNotice error={job.error} /> : null}
              {built ? (
                <>
                  <p role="status" className="text-sm text-ink-soft">
                    {s.summary(built.labels, built.sheets)}
                  </p>
                  {built.inputs !== inputs ? <Notice tone="warn">{s.stale}</Notice> : null}
                  {built.overflowed > 0 ? (
                    <Notice tone="warn">{s.overflow(built.overflowed)}</Notice>
                  ) : null}
                  <Notice>{s.printTip}</Notice>
                </>
              ) : null}
            </div>
          </Pane>

          <Pane title={s.preview} footer={sheet ? s.previewNote : undefined}>
            {outcome && !outcome.ok ? (
              <ErrorNotice error={outcome.error} />
            ) : sheet && geometry && shown ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-ink-soft">
                  {s.summary(shown.layout.labels, shown.sheets)}
                </p>
                <svg
                  role="img"
                  aria-label={s.previewAlt(shown.sheets)}
                  viewBox={`0 0 ${geometry.pageWidth} ${geometry.pageHeight}`}
                  className="h-auto w-full max-w-md self-center rounded-sm border border-line shadow-sm"
                  style={{ background: '#ffffff' }}
                >
                  {sheet.slots.map((slot, index) => (
                    <rect
                      key={index}
                      x={slot.x}
                      y={slot.y}
                      width={slot.width}
                      height={slot.height}
                      rx={2}
                      fill="none"
                      stroke="#9a9aa3"
                      strokeWidth={0.6}
                      strokeDasharray={values.outlines ? undefined : '2 2'}
                    />
                  ))}
                  {sheet.lines.map((line, index) => (
                    <text
                      key={index}
                      x={line.x}
                      y={line.y}
                      fontSize={line.size}
                      fontFamily={FONT}
                      fill="#111111"
                    >
                      {line.text}
                    </text>
                  ))}
                </svg>
              </div>
            ) : (
              <EmptyState icon={<Tags aria-hidden="true" />} title={s.emptyTitle}>
                {s.emptyHint}
              </EmptyState>
            )}
          </Pane>
        </div>
      </div>
    </ToolLayout>
  );
}
