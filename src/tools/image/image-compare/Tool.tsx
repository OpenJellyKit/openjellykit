'use client';

import { useEffect, useRef, useState } from 'react';
import { decodeImage, encodeCanvas, releaseCanvas } from '@/engines/image-canvas';
import type { DiffResult } from '@/engines/image-diff';
import { isAbortError } from '@/lib/errors';
import { context2d, createCanvas } from '@/lib/files';
import { formatNumber } from '@/lib/format';
import { code } from '@/lib/strings';
import type { Readout as ReadoutData } from '@/lib/readout';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import {
  Button,
  Card,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Pane,
  ProgressBar,
  Readout,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useObjectUrl,
  useToolRuntime,
} from '@/ui';
import {
  checkDiffSize,
  diffReadout,
  mapName,
  sizeNotes,
  sliderClips,
  toleranceLevels,
} from './logic';
import { fields } from './options';
import { s } from './strings';
import type { DiffWorkerApi } from './diff.worker';

const worker = createWorkerClient<DiffWorkerApi>(
  () => new Worker(new URL('./diff.worker.ts', import.meta.url), { type: 'module' }),
);

type Picked = { file: File; width: number; height: number };

type DiffState =
  | { status: 'idle' }
  | { status: 'working'; progress: number | null; label: string }
  | { status: 'done'; result: DiffResult; readout: ReadoutData }
  | { status: 'error'; error: unknown };

type PixelCache = { first: File; second: File; a: Uint8ClampedArray; b: Uint8ClampedArray };

/** RGBA of `file` drawn at `width` × `height`. */
async function pixelsOf(file: File, width: number, height: number, signal: AbortSignal) {
  const image = await decodeImage(file, { signal });
  let canvas: ReturnType<typeof createCanvas> | null = null;
  try {
    signal.throwIfAborted();
    canvas = createCanvas(width, height);
    const context = context2d(canvas);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image.bitmap, 0, 0, width, height);
    return context.getImageData(0, 0, width, height).data;
  } finally {
    image.close();
    if (canvas) releaseCanvas(canvas);
  }
}

function Slot({
  title,
  label,
  picked,
  onFiles,
  accept,
}: {
  title: string;
  label: string;
  picked: Picked | null;
  onFiles: (files: File[]) => void;
  accept: readonly string[] | undefined;
}) {
  return (
    <Pane title={label}>
      <Dropzone
        compact
        multiple
        accept={accept}
        title={title}
        hint={s.dropHint}
        onFiles={onFiles}
      />
      {picked ? (
        <p className="mt-2 text-sm break-all text-ink-soft">
          {s.fileInfo(picked.file.name, picked.width, picked.height)}
        </p>
      ) : null}
    </Pane>
  );
}

export default function ImageCompare() {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [first, setFirst] = useState<Picked | null>(null);
  const [second, setSecond] = useState<Picked | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [diff, setDiff] = useState<DiffState>({ status: 'idle' });
  const cache = useRef<PixelCache | null>(null);
  const mapCanvas = useRef<HTMLCanvasElement | null>(null);
  const slotJobs = useRef<{ first: AbortController | null; second: AbortController | null }>({
    first: null,
    second: null,
  });
  const slotTickets = useRef({ first: 0, second: 0 });
  const firstUrl = useObjectUrl(first?.file);
  const secondUrl = useObjectUrl(second?.file);

  function cancelTakes() {
    slotTickets.current.first += 1;
    slotTickets.current.second += 1;
    slotJobs.current.first?.abort();
    slotJobs.current.second?.abort();
    slotJobs.current = { first: null, second: null };
  }

  useEffect(
    () => () => {
      cancelTakes();
      cache.current = null;
    },
    [],
  );

  async function take(slot: 'first' | 'second', files: File[]) {
    const list = files.slice(0, 2);
    if (list.length === 0) return;
    setRefusal(null);
    const slots: readonly ('first' | 'second')[] = list.length === 2 ? ['first', 'second'] : [slot];
    const controller = new AbortController();
    const tickets = { first: slotTickets.current.first, second: slotTickets.current.second };
    for (const target of slots) {
      slotJobs.current[target]?.abort();
      slotJobs.current[target] = controller;
      tickets[target] = slotTickets.current[target] += 1;
    }
    const isCurrent = () =>
      !controller.signal.aborted &&
      slots.every((target) => slotTickets.current[target] === tickets[target]);
    try {
      const picked: Picked[] = [];
      for (const file of list) {
        const tooLarge = checkFile(file);
        if (tooLarge) throw tooLarge;
        const image = await decodeImage(file, { signal: controller.signal });
        try {
          picked.push({ file, width: image.width, height: image.height });
        } finally {
          image.close();
        }
        if (!isCurrent()) return;
      }
      if (!isCurrent()) return;
      if (picked.length === 2) {
        setFirst(picked[0]!);
        setSecond(picked[1]!);
      } else if (picked[0]) {
        (slot === 'first' ? setFirst : setSecond)(picked[0]);
      }
    } catch (error) {
      if (isCurrent() && !isAbortError(error)) setRefusal(error);
    } finally {
      for (const target of slots) {
        if (slotJobs.current[target] === controller) slotJobs.current[target] = null;
      }
    }
  }

  const diffView = values.view === 'diff';
  const tolerance = toleranceLevels(values.tolerance);

  useEffect(() => {
    if (!diffView || !first || !second) return;
    const controller = new AbortController();
    const { signal } = controller;
    const begin = setTimeout(() => {
      void (async () => {
        try {
          checkDiffSize(first);
          let pixels = cache.current;
          if (!pixels || pixels.first !== first.file || pixels.second !== second.file) {
            setDiff({ status: 'working', progress: null, label: s.opening });
            cache.current = null;
            const a = await pixelsOf(first.file, first.width, first.height, signal);
            signal.throwIfAborted();
            const b = await pixelsOf(second.file, first.width, first.height, signal);
            signal.throwIfAborted();
            pixels = { first: first.file, second: second.file, a, b };
            cache.current = pixels;
          }
          setDiff({ status: 'working', progress: 0, label: s.comparing });
          // Copies go to the worker so the cached pixels survive for the next tolerance.
          const a = pixels.a.slice();
          const b = pixels.b.slice();
          // Progress arrives on its own channel and can land after the result in some browsers.
          let finished = false;
          const result = await worker.run(
            (api) =>
              api.diff(
                transfer(a, [a.buffer]),
                transfer(b, [b.buffer]),
                first.width,
                first.height,
                tolerance,
                workerCallback((fraction: number) => {
                  if (!signal.aborted && !finished) {
                    setDiff({ status: 'working', progress: fraction, label: s.comparing });
                  }
                }),
              ),
            signal,
          );
          finished = true;
          if (signal.aborted) return;
          setDiff({
            status: 'done',
            result,
            readout: diffReadout(result, tolerance, sizeNotes(first, second)),
          });
        } catch (error) {
          if (!signal.aborted && !isAbortError(error)) setDiff({ status: 'error', error });
        }
      })();
    }, 0);
    return () => {
      clearTimeout(begin);
      controller.abort();
    };
  }, [diffView, first, second, tolerance]);

  useEffect(() => {
    const canvas = mapCanvas.current;
    if (diff.status !== 'done' || !canvas) return;
    const { map, width, height } = diff.result;
    canvas.width = width;
    canvas.height = height;
    context2d(canvas).putImageData(
      new ImageData(map as Uint8ClampedArray<ArrayBuffer>, width, height),
      0,
      0,
    );
    return () => {
      releaseCanvas(canvas);
    };
  }, [diff]);

  function swap() {
    cancelTakes();
    setFirst(second);
    setSecond(first);
  }

  function clear() {
    cancelTakes();
    setFirst(null);
    setSecond(null);
    setRefusal(null);
    setDiff({ status: 'idle' });
    cache.current = null;
  }

  const accept = runtime?.files?.accept;
  const ready = first && second && firstUrl && secondUrl;
  const aspect = first ? code`${first.width} / ${first.height}` : undefined;
  // Keeps a tall picture within the window: its width is capped so its height fits in 70vh.
  const maxWidth = first ? code`min(100%, calc(70vh * ${first.width / first.height}))` : undefined;

  return (
    <ToolLayout>
      <div className="grid gap-4 sm:grid-cols-2">
        <Slot
          label={s.before}
          title={s.dropFirst}
          picked={first}
          accept={accept}
          onFiles={(files) => void take('first', files)}
        />
        <Slot
          label={s.after}
          title={s.dropSecond}
          picked={second}
          accept={accept}
          onFiles={(files) => void take('second', files)}
        />
      </div>
      {refusal ? <ErrorNotice error={refusal} /> : null}

      <Card className="flex flex-col gap-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={swap} disabled={!first && !second}>
            {s.swap}
          </Button>
          <Button size="sm" variant="ghost" onClick={clear} disabled={!first && !second}>
            {s.clear}
          </Button>
        </div>
      </Card>

      <Pane title={s.result}>
        {!ready ? (
          <EmptyState title={s.emptyTitle}>{first || second ? s.oneMore : s.emptyText}</EmptyState>
        ) : values.view === 'slider' ? (
          <div
            role="img"
            aria-label={s.sliderAlt(first.file.name, second.file.name, values.position)}
            className="checker relative mx-auto w-full overflow-hidden rounded-md"
            style={{ aspectRatio: aspect, maxWidth }}
          >
            <img
              src={secondUrl}
              alt=""
              className="absolute inset-0 size-full"
              style={{ clipPath: sliderClips(values.position).second }}
            />
            <img
              src={firstUrl}
              alt=""
              className="absolute inset-0 size-full"
              style={{ clipPath: sliderClips(values.position).first }}
            />
            <div
              aria-hidden="true"
              className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-accent"
              style={{ left: code`${values.position}%` }}
            />
          </div>
        ) : values.view === 'side' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { picked: first, url: firstUrl, label: s.before, alt: s.beforeAlt },
              { picked: second, url: secondUrl, label: s.after, alt: s.afterAlt },
            ].map(({ picked, url, label, alt }) => (
              <figure key={label} className="flex flex-col gap-2">
                <img
                  src={url}
                  alt={alt(picked.file.name)}
                  className="checker mx-auto max-h-[70vh] w-auto max-w-full rounded-md"
                />
                <figcaption className="text-sm break-all text-ink-soft">
                  {s.figureCaption(label, picked.file.name, picked.width, picked.height)}
                </figcaption>
              </figure>
            ))}
          </div>
        ) : diff.status === 'working' ? (
          <div className="flex items-center gap-3" role="status">
            <ProgressBar value={diff.progress} label={diff.label} />
            <span className="shrink-0 text-xs text-ink-faint">{diff.label}</span>
          </div>
        ) : diff.status === 'error' ? (
          <ErrorNotice error={diff.error} />
        ) : diff.status === 'done' ? (
          <div className="flex flex-col gap-4">
            <Readout data={diff.readout} />
            <canvas
              ref={mapCanvas}
              role="img"
              aria-label={s.mapAlt(formatNumber(diff.result.changed, 0))}
              className="mx-auto h-auto max-h-[70vh] w-auto max-w-full rounded-md border border-line"
            />
            <div>
              <DownloadButton
                filename={mapName(first.file.name, second.file.name)}
                label={s.downloadMap}
                content={() => encodeCanvas(mapCanvas.current!, { type: 'image/png' })}
              />
            </div>
          </div>
        ) : null}
      </Pane>
    </ToolLayout>
  );
}
