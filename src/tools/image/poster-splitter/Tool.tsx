'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  decodeImage,
  encodeCanvas,
  releaseCanvas,
  type DecodedImage,
} from '@/engines/image-canvas';
import { isAbortError } from '@/lib/errors';
import { context2d, createCanvas } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import {
  Button,
  DownloadButton,
  Dropzone,
  ErrorNotice,
  FieldsForm,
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
import { describePlan, outputName, planPoster, type PosterPlan } from './logic';
import { fields } from './options';
import type { SliceRequest } from './pdf';
import type { PosterWorkerApi } from './poster.worker';
import { s } from './strings';

/*
 * A custom layout: the finished size, the number of sheets and the picture's resolution are shown
 * with a preview of the grid before the PDF is made, which the file converter shell cannot do.
 */

const worker = createWorkerClient<PosterWorkerApi>(
  () => new Worker(new URL('./poster.worker.ts', import.meta.url), { type: 'module' }),
);

/** The assembly page shows the whole picture this large at most, on its longer side. */
const GUIDE_PIXELS = 1600;
const PREVIEW_PIXELS = 720;
const JPEG_QUALITY = 90;

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number | null; label: string }
  | { status: 'done'; blob: Blob; name: string; sheets: number }
  | { status: 'error'; error: unknown };

/** Draws one slice (or the whole picture, small) on a white sheet and returns it as JPEG bytes. */
async function renderSlice(
  image: DecodedImage,
  plan: PosterPlan,
  request: SliceRequest,
): Promise<Uint8Array> {
  const tile = request.kind === 'tile' ? plan.tiles[request.index] : undefined;
  const source = tile?.source ?? { x: 0, y: 0, width: image.width, height: image.height };
  const fit = Math.min(1, GUIDE_PIXELS / Math.max(image.width, image.height));
  const size = tile?.pixels ?? {
    width: Math.max(1, Math.round(image.width * fit)),
    height: Math.max(1, Math.round(image.height * fit)),
  };
  const canvas = createCanvas(size.width, size.height);
  try {
    const context = context2d(canvas);
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size.width, size.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      image.bitmap,
      source.x,
      source.y,
      source.width,
      source.height,
      0,
      0,
      size.width,
      size.height,
    );
    const blob = await encodeCanvas(canvas, { type: 'image/jpeg', quality: JPEG_QUALITY });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return transfer(bytes, [bytes.buffer]);
  } finally {
    releaseCanvas(canvas);
  }
}

export default function PosterSplitter() {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [file, setFile] = useState<File | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [image, setImage] = useState<DecodedImage | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [job, setJob] = useState<Job>({ status: 'idle' });
  const controller = useRef<AbortController | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!file) return;
    const reading = new AbortController();
    let opened: DecodedImage | null = null;
    decodeImage(file, { signal: reading.signal })
      .then((decoded) => {
        if (reading.signal.aborted) {
          decoded.close();
          return;
        }
        opened = decoded;
        setImage(decoded);
      })
      .catch((error: unknown) => {
        if (!reading.signal.aborted) setLoadError(error);
      });
    return () => {
      reading.abort();
      controller.current?.abort();
      opened?.close();
    };
  }, [file]);

  const planned = useMemo(() => {
    if (!image) return null;
    try {
      return { plan: planPoster(image.width, image.height, values) };
    } catch (error) {
      return { error };
    }
  }, [image, values]);
  const plan = planned?.plan ?? null;

  const hasCanvas = Boolean(file && image && plan);

  useEffect(() => {
    if (!hasCanvas) return;
    const element = preview.current;
    return () => releaseCanvas(element);
  }, [hasCanvas]);

  // The preview: the picture with the line where each sheet's left and top edge will fall.
  useEffect(() => {
    const canvas = preview.current;
    if (!canvas || !image || !plan) return;
    const fit = Math.min(1, PREVIEW_PIXELS / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * fit));
    canvas.height = Math.max(1, Math.round(image.height * fit));
    const context = canvas.getContext('2d');
    if (!context) return;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image.bitmap, 0, 0, canvas.width, canvas.height);
    const toPixels = canvas.width / plan.posterWidth;
    context.lineWidth = 2;
    for (const pass of ['#ffffff', '#000000']) {
      context.strokeStyle = pass;
      context.setLineDash(pass === '#000000' ? [6, 6] : []);
      context.beginPath();
      for (let column = 1; column < plan.columns; column += 1) {
        const x = column * (plan.printable.width - plan.overlap) * toPixels;
        context.moveTo(x, 0);
        context.lineTo(x, canvas.height);
      }
      for (let row = 1; row < plan.rows; row += 1) {
        const y = row * (plan.printable.height - plan.overlap) * toPixels;
        context.moveTo(0, y);
        context.lineTo(canvas.width, y);
      }
      context.stroke();
    }
  }, [image, plan]);

  const readout = plan && image ? describePlan(plan, image.width, image.height) : undefined;
  const working = job.status === 'working';

  const change: typeof set = (...args) => {
    set(...args);
    setJob((current) => (current.status === 'done' ? { status: 'idle' } : current));
  };

  function take(files: File[]) {
    const next = files[0];
    if (!next) return;
    const tooLarge = checkFile(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    controller.current?.abort();
    setJob({ status: 'idle' });
    setImage(null);
    setLoadError(null);
    setFile(next);
  }

  async function make() {
    if (!file || !image || !plan) return;
    const run = new AbortController();
    controller.current = run;
    const guide = values.guide;
    const update = (next: Job) => {
      if (controller.current === run && !run.signal.aborted) setJob(next);
    };
    update({ status: 'working', progress: 0, label: s.preparing });
    try {
      const bytes = await worker.run(
        (api) =>
          api.write(
            plan,
            guide,
            workerCallback((request: SliceRequest) => renderSlice(image, plan, request)),
            workerCallback((done: number, total: number) =>
              update({
                status: 'working',
                progress: done / total,
                label: done === total ? s.writing : s.sheetOf(done + 1, total),
              }),
            ),
          ),
        run.signal,
      );
      update({
        status: 'done',
        blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
        name: outputName(file.name, plan),
        sheets: plan.tiles.length,
      });
    } catch (error) {
      if (controller.current === run) {
        setJob(isAbortError(error) ? { status: 'idle' } : { status: 'error', error });
      }
    } finally {
      if (controller.current === run) controller.current = null;
    }
  }

  if (!file) {
    return (
      <ToolLayout>
        <Dropzone
          accept={runtime?.files?.accept}
          multiple={false}
          onFiles={take}
          title={s.dropTitle}
          hint={s.dropHint}
        />
        {refusal ? <ErrorNotice error={refusal} /> : null}
      </ToolLayout>
    );
  }

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-2">
        <Pane title={s.settings}>
          <div className="flex flex-col gap-4">
            <FieldsForm fields={fields} values={values} onChange={change} />
            <Dropzone
              compact
              accept={runtime?.files?.accept}
              multiple={false}
              onFiles={take}
              title={s.chooseAnother}
              disabled={working}
              paste={false}
            />
            {refusal ? <ErrorNotice error={refusal} /> : null}
          </div>
        </Pane>

        <Pane title={s.layout} footer={file.name}>
          <div className="flex flex-col gap-4">
            {!image && !loadError ? <ProgressBar value={null} label={s.opening} /> : null}
            {loadError ? <ErrorNotice error={loadError} /> : null}
            {image && plan ? (
              <canvas
                ref={preview}
                role="img"
                aria-label={s.previewAlt(plan.columns, plan.rows)}
                className="mx-auto h-auto max-h-96 max-w-full rounded-md"
              />
            ) : null}
            <ReadoutStatus summary={readout?.summary} />
            {planned?.error ? <ErrorNotice error={planned.error} /> : null}
            {readout ? <Readout data={{ ...readout, summary: undefined }} /> : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" disabled={!plan || working} onClick={() => void make()}>
                {s.make}
              </Button>
              {working ? (
                <Button variant="ghost" onClick={() => controller.current?.abort()}>
                  {s.cancel}
                </Button>
              ) : null}
              {job.status === 'done' ? (
                <DownloadButton
                  filename={job.name}
                  content={job.blob}
                  label={s.download}
                  variant="primary"
                />
              ) : null}
            </div>
            {job.status === 'working' ? (
              <ProgressBar value={job.progress} label={job.label} />
            ) : null}
            {job.status === 'error' ? <ErrorNotice error={job.error} /> : null}
            {job.status === 'done' ? (
              <Notice tone="ok" role="status">
                {s.done(job.sheets, formatBytes(job.blob.size))}
              </Notice>
            ) : null}
          </div>
        </Pane>
      </div>
    </ToolLayout>
  );
}
