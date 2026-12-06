'use client';

import { FileText, Presentation, Sparkles, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { isAbortError, ToolError } from '@/lib/errors';
import { readBytes } from '@/lib/files';
import { formatBytes } from '@/lib/format';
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
  deckFileName,
  deckReport,
  dpiOf,
  PICTURE_TYPES,
  placePicture,
  slideSize,
  type DeckFacts,
  type SlideSize,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

/*
 * One PDF in, one presentation and a report out. No shell reports after converting, so the
 * layout is composed here. pdf.js parses in its own worker; pages are drawn here one at a time.
 */

type Done = { blob: Blob; name: string; facts: DeckFacts; inputs: object };
type Job =
  | { state: 'idle' }
  | { state: 'running'; progress: number | null; label: string }
  | { state: 'done'; done: Done }
  | { state: 'error'; error: unknown };

async function makeDeck(
  file: File,
  values: Options,
  signal: AbortSignal,
  progress: (fraction: number | null, label: string) => void,
): Promise<{ blob: Blob; facts: DeckFacts }> {
  progress(null, s.loadingEngine);
  const [{ pagePicture }, pdf] = await Promise.all([
    import('./render'),
    readBytes(file).then((bytes) => openPdf(bytes)),
  ]);
  try {
    signal.throwIfAborted();
    const pages = choosePages(values.pages, pdf.numPages);
    const dpi = dpiOf(values.resolution);
    const picture = PICTURE_TYPES[values.format];
    // Each picture goes into the file as soon as it is drawn, so none is held twice.
    const { openDeck } = await import('./package');
    const deck = await openDeck({
      count: pages.length,
      title: file.name.replace(/\.pdf$/i, ''),
      created: new Date(),
    });
    let slide: (SlideSize & { clamped: boolean }) | null = null;
    const reduced: number[] = [];
    let fitted = 0;
    let total = 0;
    for (const [position, index] of pages.entries()) {
      signal.throwIfAborted();
      progress(position / pages.length, s.pageOf(position + 1, pages.length));
      const result = await pagePicture(
        pdf,
        index + 1,
        dpi,
        { type: picture.mime, quality: values.quality },
        signal,
      );
      slide ??= slideSize(result.size);
      const placement = placePicture(result.size, slide);
      if (placement.fitted) fitted += 1;
      if (result.reduced) reduced.push(index + 1);
      total += result.blob.size;
      checkOutputBytes(total);
      deck.add({
        picture: new Uint8Array(await result.blob.arrayBuffer()),
        format: values.format,
        placement,
        alt: s.altText(index + 1, file.name || s.untitled),
        name: s.pictureName(index + 1),
      });
    }
    if (!slide) throw new ToolError(s.noPages);
    signal.throwIfAborted();
    progress(null, s.packing);
    const blob = deck.finish(slide);
    return {
      blob,
      facts: {
        slides: pages.length,
        slide,
        bytes: blob.size,
        format: values.format,
        dpi,
        reduced,
        fitted,
      },
    };
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export default function PdfToPptx() {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [file, setFile] = useState<File | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [job, setJob] = useState<Job>({ state: 'idle' });
  const controller = useRef<AbortController | null>(null);

  // A new object whenever the file or an option changes: a deck made from older ones is stale.
  const inputs = useMemo(() => ({ file, values }), [file, values]);
  const done = job.state === 'done' ? job.done : null;
  const report = useMemo(() => (done ? deckReport(done.facts) : null), [done]);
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
      const { blob, facts } = await makeDeck(file, values, abort.signal, (progress, label) => {
        if (controller.current === abort) setJob({ state: 'running', progress, label });
      });
      if (controller.current !== abort) return;
      setJob({
        state: 'done',
        done: { blob, facts, name: deckFileName(file.name), inputs: startedWith },
      });
    } catch (error) {
      if (controller.current !== abort) return;
      setJob(isAbortError(error) ? { state: 'idle' } : { state: 'error', error });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }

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
                  label={s.download}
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
                  icon={<Presentation aria-hidden="true" />}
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
              <p className="text-sm text-ink-soft">{s.picturesNotice}</p>
              <ReadoutStatus summary={report?.summary} />
              {job.state === 'running' ? (
                <ProgressBar value={job.progress} label={job.label} />
              ) : null}
              {job.state === 'error' ? <ErrorNotice error={job.error} /> : null}
              {done && report ? (
                <>
                  {done.inputs !== inputs ? <Notice tone="warn">{s.stale}</Notice> : null}
                  <Readout data={{ ...report, summary: undefined }} />
                </>
              ) : job.state === 'idle' ? (
                <EmptyState icon={<Presentation aria-hidden="true" />} title={s.emptyTitle}>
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
