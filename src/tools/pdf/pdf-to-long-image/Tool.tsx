'use client';

import { FileText, GalleryVertical, Sparkles, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { MAX_SIDE, maxCanvasPixels } from '@/engines/image-canvas';
import { isAbortError } from '@/lib/errors';
import { readBytes } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import type { Readout as ReadoutData } from '@/lib/readout';
import { openPdf } from '@/lib/vendor/pdfjs';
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
  Readout,
  ReadoutStatus,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import {
  checkOutputBytes,
  choosePages,
  IMAGE_TYPES,
  imageName,
  longReport,
  partName,
  planLongImage,
  zipName,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

/*
 * One PDF in, one tall picture (or numbered parts in a zip) and a report out. No shell reports
 * after converting, so the layout is composed here. pdf.js parses in its own worker; pages are
 * drawn here one at a time.
 */

type Done = { blob: Blob; name: string; report: ReadoutData; inputs: object };
type Job =
  | { state: 'idle' }
  | { state: 'running'; progress: number | null; label: string }
  | { state: 'done'; done: Done }
  | { state: 'error'; error: unknown };

async function makeLongImage(
  file: File,
  values: Options,
  signal: AbortSignal,
  progress: (fraction: number | null, label: string) => void,
): Promise<{ blob: Blob; name: string; report: ReadoutData }> {
  progress(null, s.loadingEngine);
  const [{ drawPart, measurePages }, pdf] = await Promise.all([
    import('./render'),
    readBytes(file).then((bytes) => openPdf(bytes)),
  ]);
  try {
    signal.throwIfAborted();
    const indices = choosePages(values.pages, pdf.numPages);
    const boxes = await measurePages(pdf, indices, signal, (done) =>
      progress(null, s.measuring(done + 1, indices.length)),
    );
    // Decided before anything is drawn: how many pictures, and which pages go in each.
    const limits = { maxPixels: maxCanvasPixels(), maxSide: MAX_SIDE };
    const plan = planLongImage(boxes, { width: values.width, gap: values.gap }, limits);
    const type = IMAGE_TYPES[values.format];
    const outputs: { name: string; blob: Blob }[] = [];
    let drawn = 0;
    let total = 0;
    for (const [at, part] of plan.parts.entries()) {
      const blob = await drawPart(
        pdf,
        part,
        values.background,
        { type: type.mime, quality: values.quality },
        signal,
        () => {
          progress(drawn / indices.length, s.drawing(drawn + 1, indices.length));
          drawn += 1;
        },
      );
      progress(drawn / indices.length, s.saving(at + 1, plan.parts.length));
      total += blob.size;
      checkOutputBytes(total);
      outputs.push({ name: partName(file.name, at + 1, plan.parts.length, values.format), blob });
    }
    const only = outputs.length === 1 ? outputs[0] : undefined;
    if (only) {
      return {
        blob: only.blob,
        name: imageName(file.name, values.format),
        report: longReport(plan, limits, only.blob.size),
      };
    }
    progress(null, s.zipping);
    const { zipFiles } = await import('@/lib/download');
    const zip = await zipFiles(outputs, { signal });
    return { blob: zip, name: zipName(file.name), report: longReport(plan, limits, zip.size) };
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export default function PdfToLongImage() {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [file, setFile] = useState<File | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [job, setJob] = useState<Job>({ state: 'idle' });
  const controller = useRef<AbortController | null>(null);

  // A new object whenever the file or an option changes: a picture made from older ones is stale.
  const inputs = useMemo(() => ({ file, values }), [file, values]);
  const done = job.state === 'done' ? job.done : null;
  const running = job.state === 'running';

  function take(files: File[]) {
    const next = files[0];
    if (!next) return;
    const tooLarge = checkFile(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    controller.current?.abort();
    setFile(next);
    setJob({ state: 'idle' });
  }

  async function loadSample() {
    try {
      const { samplePdf } = await import('./sample');
      take([await samplePdf()]);
    } catch (error) {
      setRefusal(error);
    }
  }

  async function convert() {
    if (!file) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const startedWith = inputs;
    setJob({ state: 'running', progress: null, label: s.loadingEngine });
    try {
      const result = await makeLongImage(file, values, abort.signal, (progress, label) => {
        if (controller.current === abort) setJob({ state: 'running', progress, label });
      });
      if (controller.current !== abort) return;
      setJob({ state: 'done', done: { ...result, inputs: startedWith } });
    } catch (error) {
      if (controller.current !== abort) return;
      setJob(isAbortError(error) ? { state: 'idle' } : { state: 'error', error });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }

  const several = done ? done.name.endsWith('.zip') : false;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.document}
            actions={
              <IconButton
                label={s.loadSample}
                icon={<Sparkles aria-hidden="true" />}
                disabled={running}
                onClick={() => void loadSample()}
              />
            }
          >
            {file ? (
              <div className="flex items-center gap-3">
                <FileText aria-hidden="true" className="size-5 shrink-0 text-ink-soft" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{file.name}</p>
                  <p className="font-mono text-xs text-ink-faint tabular">
                    {formatBytes(file.size)}
                  </p>
                </div>
                <IconButton
                  label={s.removeFile}
                  icon={<X aria-hidden="true" />}
                  disabled={running}
                  onClick={() => {
                    setFile(null);
                    setJob({ state: 'idle' });
                  }}
                />
              </div>
            ) : (
              <Dropzone
                multiple={false}
                accept={runtime?.files?.accept}
                title={s.dropTitle}
                hint={s.dropHint}
                onFiles={take}
              />
            )}
          </Pane>
          {refusal ? <ErrorNotice error={refusal} /> : null}
          <Pane title={s.options}>
            <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
          </Pane>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.result}
            actions={
              done ? (
                <DownloadButton
                  label={several ? s.downloadZip : s.downloadOne}
                  variant="primary"
                  filename={done.name}
                  content={done.blob}
                />
              ) : null
            }
          >
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant={done ? 'secondary' : 'primary'}
                  icon={<GalleryVertical aria-hidden="true" />}
                  disabled={running || !file}
                  onClick={() => void convert()}
                >
                  {s.convert}
                </Button>
                {running ? (
                  <Button variant="ghost" onClick={() => controller.current?.abort()}>
                    {s.cancel}
                  </Button>
                ) : null}
              </div>
              <ReadoutStatus summary={done?.report.summary} />
              {job.state === 'running' ? (
                <ProgressBar value={job.progress} label={job.label} />
              ) : null}
              {job.state === 'error' ? <ErrorNotice error={job.error} /> : null}
              {done ? (
                <>
                  {done.inputs !== inputs ? <Notice tone="warn">{s.stale}</Notice> : null}
                  <Readout data={{ ...done.report, summary: undefined }} />
                </>
              ) : job.state === 'idle' ? (
                <EmptyState icon={<GalleryVertical aria-hidden="true" />} title={s.emptyTitle}>
                  {s.emptyHint}
                </EmptyState>
              ) : null}
            </div>
          </Pane>
        </div>
      </div>
    </ToolLayout>
  );
}
