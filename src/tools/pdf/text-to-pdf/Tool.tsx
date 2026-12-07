'use client';

import { Eraser, FileText, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ToolError, isAbortError } from '@/lib/errors';
import { baseName, extensionOf, readBytes, readText, releaseCanvas } from '@/lib/files';
import { createWorkerClient, workerCallback } from '@/lib/worker';
import {
  Button,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  LazyResultBar,
  Notice,
  Pane,
  preloadResultBar,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useRunShortcut,
  useToolRuntime,
} from '@/ui';
import type { ComposeWorkerApi } from './compose.worker';
import type { NamedBytes } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A text area, two optional extra inputs (images the document names, a font
 * for other scripts), the options, and a result with a preview: no shell has
 * that shape. Markdown and HTML are mapped to blocks here (they need a DOM);
 * the layout and pdf-lib run in a worker.
 */

const worker = createWorkerClient<ComposeWorkerApi>(
  () => new Worker(new URL('./compose.worker.ts', import.meta.url), { type: 'module' }),
);

const IMAGE_ACCEPT = ['image/*', '.heic', '.heif', '.avif', '.webp'];
const FONT_ACCEPT = ['.ttf', '.otf', 'font/ttf', 'font/otf'];
const PREVIEW_WIDTH = 320;

type Built = { bytes: Uint8Array; pages: number; notes: string[]; name: string; inputs: object };
type Job =
  | { state: 'idle' }
  | { state: 'running'; progress: number | null; label: string }
  | { state: 'done'; built: Built }
  | { state: 'error'; error: unknown };

export default function TextToPdf() {
  const { values, set } = useFieldValues(fields);
  const { checkText, checkTextFile, checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [images, setImages] = useState<NamedBytes[]>([]);
  const [font, setFont] = useState<NamedBytes | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [job, setJob] = useState<Job>({ state: 'idle' });
  const [previewFailed, setPreviewFailed] = useState<Built | null>(null);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const canvas = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
      controller.current = null;
    };
  }, []);

  // A new object whenever anything that shapes the PDF changes: a PDF made
  // from an older one is out of date.
  const inputs = useMemo(() => ({ text, values, images, font }), [text, values, images, font]);

  const built = job.state === 'done' ? job.built : null;
  const previewError = built !== null && previewFailed === built;
  useEffect(() => {
    if (!built || !canvas.current) return;
    const abort = new AbortController();
    const target = canvas.current;
    void import('./preview')
      .then(({ drawFirstPage }) =>
        abort.signal.aborted
          ? undefined
          : drawFirstPage(built.bytes, target, PREVIEW_WIDTH, abort.signal),
      )
      .catch((error: unknown) => {
        if (!abort.signal.aborted && !isAbortError(error)) setPreviewFailed(built);
      });
    return () => {
      abort.abort();
      releaseCanvas(target);
    };
  }, [built]);

  function takeText(next: string, name: string | null = null) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    setText(next);
    setFileName(name);
    // Text is in: a PDF is likely, so the bar that will hold it is fetched now.
    if (next) preloadResultBar();
  }

  async function openFile(files: File[]) {
    const file = files[0];
    if (!file) return;
    const tooLarge = checkTextFile(file);
    if (tooLarge) {
      setRefusal(tooLarge);
      return;
    }
    const [{ formatFromName }, content] = await Promise.all([import('./logic'), readText(file)]);
    if (!mounted.current) return;
    const format = formatFromName(file.name);
    if (format && format !== values.format) set('format', format);
    takeText(content, file.name);
  }

  async function addImages(files: File[]) {
    const { MAX_IMAGES } = await import('./logic');
    if (!mounted.current) return;
    const room = MAX_IMAGES - images.length;
    if (files.length > room) setRefusal(new ToolError(s.tooManyImages(MAX_IMAGES)));
    const added: NamedBytes[] = [];
    for (const file of files.slice(0, Math.max(0, room))) {
      const tooLarge = checkFile(file);
      if (tooLarge) {
        setRefusal(tooLarge);
        continue;
      }
      const bytes = await readBytes(file);
      if (!mounted.current) return;
      added.push({ name: file.name, bytes });
    }
    if (added.length > 0 && mounted.current) {
      setImages((current) => [
        ...current.filter((image) => !added.some((next) => next.name === image.name)),
        ...added,
      ]);
    }
  }

  async function addFont(files: File[]) {
    const file = files[0];
    if (!file) return;
    if (!['ttf', 'otf'].includes(extensionOf(file.name))) {
      setRefusal(new ToolError(s.notAFont(file.name)));
      return;
    }
    const tooLarge = checkFile(file);
    if (tooLarge) {
      setRefusal(tooLarge);
      return;
    }
    setRefusal(null);
    const bytes = await readBytes(file);
    if (!mounted.current) return;
    setFont({ name: file.name, bytes });
  }

  async function make() {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const startedWith = inputs;
    setJob({ state: 'running', progress: null, label: s.layingOut });
    try {
      const { pdfName, setupFor, sourceBlocks } = await import('./logic');
      abort.signal.throwIfAborted();
      const source = await sourceBlocks(text, values, images, abort.signal);
      abort.signal.throwIfAborted();
      const title = source.title ?? (fileName ? baseName(fileName) : undefined);
      setJob({ state: 'running', progress: null, label: s.loadingFonts });
      const result = await worker.run(
        (api) =>
          api.compose(
            source.blocks,
            setupFor(values, title),
            font?.bytes,
            // Progress travels on its own channel and can arrive after the result
            // (Firefox, Safari): it only ever updates a job that is still running.
            workerCallback((fraction: number) => {
              if (controller.current !== abort || abort.signal.aborted || !mounted.current) return;
              setJob((current) =>
                current.state === 'running'
                  ? { state: 'running', progress: fraction, label: s.layingOut }
                  : current,
              );
            }),
          ),
        abort.signal,
      );
      if (abort.signal.aborted || !mounted.current) return;
      setJob({
        state: 'done',
        built: {
          bytes: result.bytes,
          pages: result.pages,
          notes: source.notes,
          name: pdfName(fileName, values.format),
          inputs: startedWith,
        },
      });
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

  const placeholder =
    values.format === 'markdown'
      ? s.placeholderMarkdown
      : values.format === 'html'
        ? s.placeholderHtml
        : s.placeholderText;
  const sample =
    values.format === 'markdown'
      ? s.sampleMarkdown
      : values.format === 'html'
        ? s.sampleHtml
        : s.sampleText;
  const running = job.state === 'running';
  const canMake = !running && text.trim() !== '';
  // One Blob for as long as the PDF stands, so Save, Share and a drag all hand over the same file.
  const outputs = useMemo(
    () =>
      built
        ? [
            {
              name: built.name,
              blob: new Blob([built.bytes as Uint8Array<ArrayBuffer>], {
                type: 'application/pdf',
              }),
            },
          ]
        : [],
    [built],
  );
  const runKeys = useRunShortcut(canMake ? () => void make() : undefined);

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.source}
            flush
            actions={
              <div className="flex items-center gap-0.5">
                <IconButton
                  label={s.loadSample}
                  icon={<Sparkles aria-hidden="true" />}
                  onClick={() => takeText(sample)}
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
              label={s.sourceLabel}
              hideLabel
              bare
              mono={values.format !== 'text'}
              value={text}
              onChange={(next) => takeText(next, fileName)}
              placeholder={placeholder}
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

          {values.format !== 'text' ? (
            <Pane title={s.images} footer={s.imagesHint}>
              <div className="flex flex-col gap-2">
                <Dropzone
                  compact
                  paste={false}
                  accept={IMAGE_ACCEPT}
                  title={s.dropImages}
                  onFiles={(files) => void addImages(files)}
                />
                {images.length > 0 ? (
                  <ul className="flex flex-wrap gap-1.5">
                    {images.map((image) => (
                      <li
                        key={image.name}
                        className="flex items-center gap-1 rounded-md border border-line py-0.5 pr-0.5 pl-2 text-sm"
                      >
                        <span className="max-w-48 truncate">{image.name}</span>
                        <IconButton
                          label={s.removeImage(image.name)}
                          icon={<X aria-hidden="true" />}
                          onClick={() =>
                            setImages((current) => current.filter((item) => item !== image))
                          }
                        />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </Pane>
          ) : null}

          <Pane title={s.customFont} footer={s.customFontHint}>
            {font ? (
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">{font.name}</span>
                <IconButton
                  label={s.removeFont}
                  icon={<X aria-hidden="true" />}
                  onClick={() => setFont(null)}
                />
              </div>
            ) : (
              <Dropzone
                compact
                paste={false}
                multiple={false}
                accept={FONT_ACCEPT}
                title={s.dropFont}
                onFiles={(files) => void addFont(files)}
              />
            )}
          </Pane>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Pane title={s.options}>
            <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
          </Pane>
          <Pane title={s.result}>
            <div className="flex flex-col gap-3">
              {running || built ? (
                // Make PDF, then Cancel, then Save, in one spot.
                <LazyResultBar
                  label={s.resultBar}
                  status={running ? 'working' : built && built.inputs !== inputs ? 'stale' : 'done'}
                  headline={s.pdfReady}
                  detail={built ? s.summary(built.pages, built.bytes.byteLength) : undefined}
                  outputs={outputs}
                  progress={job.state === 'running' ? job.progress : null}
                  progressLabel={job.state === 'running' ? job.label : undefined}
                  onCancel={() => controller.current?.abort()}
                  onRunAgain={canMake ? () => void make() : undefined}
                  runAgainLabel={s.makeAgain}
                  runShortcut={runKeys}
                  staleNote={s.staleNote}
                  next={runtime?.next}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="primary"
                    size="lg"
                    icon={<FileText aria-hidden="true" />}
                    disabled={!canMake}
                    aria-keyshortcuts="Control+Enter Meta+Enter"
                    title={runKeys ? s.withShortcut(s.makePdf, runKeys) : undefined}
                    onClick={() => void make()}
                  >
                    {s.makePdf}
                  </Button>
                </div>
              )}
              {job.state === 'error' ? <ErrorNotice error={job.error} /> : null}
              {built ? (
                <>
                  <p role="status" className="sr-only">
                    {s.summary(built.pages, built.bytes.byteLength)}
                  </p>
                  {built.notes.map((note) => (
                    <Notice key={note} tone="warn">
                      {note}
                    </Notice>
                  ))}
                  {previewError ? (
                    <Notice>{s.previewFailed}</Notice>
                  ) : (
                    <canvas
                      ref={canvas}
                      role="img"
                      aria-label={s.previewAlt(built.pages)}
                      className="h-auto w-full max-w-80 self-center rounded-sm border border-line bg-surface shadow-sm"
                    />
                  )}
                </>
              ) : job.state === 'idle' ? (
                <EmptyState icon={<FileText aria-hidden="true" />} title={s.emptyTitle}>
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
