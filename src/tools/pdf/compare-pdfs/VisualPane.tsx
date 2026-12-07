'use client';

import { ChevronsLeftRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { DiffResult } from '@/engines/image-diff';
import { cx } from '@/lib/cx';
import { isAbortError } from '@/lib/errors';
import { canvasToBlob, context2d, createCanvas, releaseCanvas } from '@/lib/files';
import { clamp, formatNumber } from '@/lib/format';
import { code } from '@/lib/strings';
import { transfer } from '@/lib/worker';
import {
  Badge,
  DownloadButton,
  ErrorNotice,
  Notice,
  Pane,
  ProgressBar,
  Segmented,
  Skeleton,
} from '@/ui';
import type { OpenedPdf } from '@/ui/pdf-stage';
import { diffImageName, shareText, sizeText, TOLERANCE } from './logic';
import { fields, type Options } from './options';
import { drawPair, type PagePair } from './pages';
import { s } from './strings';
import { pixelWorker } from './workers';

type SetOption = <K extends keyof Options>(key: K, value: Options[K]) => void;

const asImage = (pixels: Uint8ClampedArray, width: number, height: number) =>
  new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, width, height);

// Paper is white in both themes, as a PDF reader shows it.
const PAPER = 'block h-auto w-full rounded-md border border-line bg-white shadow-lift';

/** Pixels on the page. With a label it is a picture with a name; without, decoration. */
function PixelCanvas({
  image,
  label,
  className,
  style,
}: {
  image: ImageData;
  label?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    if (target.width !== image.width || target.height !== image.height) {
      target.width = image.width;
      target.height = image.height;
    }
    target.getContext('2d')?.putImageData(image, 0, 0);
  }, [image]);
  useEffect(() => {
    const target = canvas.current;
    return () => releaseCanvas(target);
  }, []);
  return (
    <canvas
      ref={canvas}
      width={image.width}
      height={image.height}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
      style={style}
    />
  );
}

/**
 * The original over the revised, with a divider to pull across: a pointer or a finger drags it
 * from anywhere on the page, and the arrow keys move it once it has focus.
 */
function SplitView({ a, b, label }: { a: ImageData; b: ImageData; label: string }) {
  const [position, setPosition] = useState(50);
  const frame = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  function follow(event: PointerEvent) {
    const box = frame.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    setPosition(clamp(Math.round(((event.clientX - box.left) / box.width) * 1000) / 10, 0, 100));
  }

  function onKeyDown(event: KeyboardEvent) {
    const step = event.shiftKey ? 10 : 1;
    const to =
      event.key === 'ArrowLeft' || event.key === 'ArrowDown'
        ? position - step
        : event.key === 'ArrowRight' || event.key === 'ArrowUp'
          ? position + step
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? 100
              : null;
    if (to === null) return;
    event.preventDefault();
    setPosition(clamp(Math.round(to), 0, 100));
  }

  const percent = Math.round(position);
  return (
    <div className="flex flex-col gap-2">
      <div
        ref={frame}
        data-split=""
        role="group"
        aria-label={label}
        className={cx(PAPER, 'relative cursor-ew-resize touch-pan-y overflow-hidden select-none')}
        style={{ aspectRatio: code`${a.width} / ${a.height}` }}
        onPointerDown={(event) => {
          if (event.pointerType === 'mouse' && event.button !== 0) return;
          dragging.current = true;
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            // A pointer the browser does not track cannot be captured; dragging still works.
          }
          follow(event);
          handle.current?.focus({ preventScroll: true });
        }}
        onPointerMove={(event) => {
          if (dragging.current) follow(event);
        }}
        onPointerUp={() => {
          dragging.current = false;
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
        onLostPointerCapture={() => {
          dragging.current = false;
        }}
      >
        <PixelCanvas image={b} className="absolute inset-0 size-full" />
        <PixelCanvas
          image={a}
          className="absolute inset-0 size-full"
          style={{ clipPath: code`inset(0 ${100 - position}% 0 0)` }}
        />
        <span
          aria-hidden="true"
          className="absolute top-2 left-2 rounded-sm border border-line bg-surface/90 px-1.5 py-0.5 font-mono text-2xs text-ink"
        >
          {s.labelA}
        </span>
        <span
          aria-hidden="true"
          className="absolute top-2 right-2 rounded-sm border border-line bg-surface/90 px-1.5 py-0.5 font-mono text-2xs text-ink"
        >
          {s.labelB}
        </span>
        <div
          ref={handle}
          role="slider"
          tabIndex={0}
          aria-label={s.splitLabel}
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={s.splitValue(percent)}
          onKeyDown={onKeyDown}
          className="group absolute inset-y-0 w-11 -translate-x-1/2 outline-none"
          style={{ left: code`${position}%` }}
        >
          <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-accent" />
          <span className="absolute top-1/2 left-1/2 flex size-9 -translate-1/2 items-center justify-center rounded-full border border-accent-line bg-surface text-accent-text shadow-lift group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-accent">
            <ChevronsLeftRight aria-hidden="true" className="size-4" />
          </span>
        </div>
      </div>
      <p className="text-xs text-ink-faint">{s.splitHint}</p>
    </div>
  );
}

function Figure({
  image,
  label,
  caption,
  missing,
}: {
  image: ImageData | null;
  label: string;
  caption: string;
  missing: string;
}) {
  return (
    <figure className="flex min-w-0 flex-col gap-2">
      {image ? (
        <PixelCanvas image={image} label={label} className={PAPER} />
      ) : (
        <div className="flex min-h-40 flex-1 items-center justify-center rounded-md border border-dashed border-line bg-sunken/50 px-4 py-10 text-center text-sm text-ink-soft">
          {missing}
        </div>
      )}
      <figcaption className="text-xs break-words text-ink-faint">{caption}</figcaption>
    </figure>
  );
}

export function VisualPane({
  a,
  b,
  page,
  values,
  set,
}: {
  a: OpenedPdf;
  b: OpenedPdf;
  page: number;
  values: Options;
  set: SetOption;
}) {
  const [pair, setPair] = useState<PagePair | null>(null);
  const [map, setMap] = useState<{ pair: PagePair; result: DiffResult } | null>(null);
  const [failure, setFailure] = useState<{ page: number; error: unknown } | null>(null);
  const tolerance = TOLERANCE[values.sensitivity];

  useEffect(() => {
    const controller = new AbortController();
    drawPair(a.pdf, b.pdf, page, controller.signal).then(
      (drawn) => {
        if (!controller.signal.aborted) setPair(drawn);
      },
      (error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) setFailure({ page, error });
      },
    );
    return () => controller.abort();
  }, [a, b, page]);

  useEffect(() => {
    if (!pair?.a || !pair.b) return;
    const controller = new AbortController();
    // Copies go to the worker, so the pixels on show survive for the next sensitivity.
    const first = pair.a.slice();
    const second = pair.b.slice();
    pixelWorker
      .run((api) =>
        api.map(
          transfer(first, [first.buffer]),
          transfer(second, [second.buffer]),
          pair.plan.width,
          pair.plan.height,
          tolerance,
        ),
      )
      .then(
        (result) => {
          if (!controller.signal.aborted) setMap({ pair, result });
        },
        (error: unknown) => {
          if (!controller.signal.aborted && !isAbortError(error)) {
            setFailure({ page: pair.page, error });
          }
        },
      );
    return () => {
      controller.abort();
    };
  }, [pair, tolerance]);

  const images = useMemo(() => {
    if (!pair) return null;
    const { width, height } = pair.plan;
    return {
      a: pair.a ? asImage(pair.a, width, height) : null,
      b: pair.b ? asImage(pair.b, width, height) : null,
    };
  }, [pair]);
  const result = map && map.pair === pair ? map.result : null;
  const mapImage = useMemo(
    () => (result ? asImage(result.map, result.width, result.height) : null),
    [result],
  );

  const error = failure?.page === page ? failure.error : null;
  // The last page drawn stays up, dimmed, until the one asked for arrives: nothing jumps.
  const stale = pair !== null && pair.page !== page;
  const shown = pair?.page ?? page;
  const lone = images && (!images.a || !images.b) ? (images.a ?? images.b) : null;
  const captionA = pair?.sizeA ? s.captionA(a.file.name, sizeText(pair.sizeA)) : '';
  const captionB = pair?.sizeB ? s.captionB(b.file.name, sizeText(pair.sizeB)) : '';

  return (
    <Pane title={s.visualTitle(page)}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <Segmented
            label={fields.view.label}
            value={values.view}
            options={fields.view.options}
            onChange={(view) => set('view', view)}
            // Three choices in a 320 px screen: less padding, so "Side by side" is not cut short.
            className="max-[359px]:[&_label]:px-1"
          />
          <Segmented
            label={fields.sensitivity.label}
            value={values.sensitivity}
            options={fields.sensitivity.options}
            onChange={(sensitivity) => set('sensitivity', sensitivity)}
          />
        </div>
        <p className="text-xs text-ink-faint">{s.sensitivityHelp}</p>

        {error ? (
          <ErrorNotice error={error} />
        ) : !pair || !images ? (
          <div className="flex flex-col gap-3" role="status">
            <ProgressBar label={s.drawing} />
            <Skeleton className="mx-auto aspect-[17/22] w-full max-w-3xl" />
          </div>
        ) : (
          <div aria-busy={stale} className={cx('flex flex-col gap-3 shade', stale && 'opacity-60')}>
            <div className="flex flex-wrap items-center gap-2">
              {lone ? null : (
                // Stays mounted while its words change, so the new figure is announced.
                <span role="status" className="inline-flex">
                  {result ? (
                    <Badge tone={result.changed > 0 ? 'warn' : 'ok'}>
                      <span data-pixel-share="">
                        {result.changed > 0
                          ? s.share(shareText(result.changed, result.total))
                          : s.shareNone}
                      </span>
                    </Badge>
                  ) : (
                    <Badge>{s.drawing}</Badge>
                  )}
                </span>
              )}
              {mapImage && !lone ? (
                <DownloadButton
                  filename={diffImageName(a.file.name, b.file.name, shown)}
                  label={s.downloadDiff}
                  content={async () => {
                    const canvas = createCanvas(mapImage.width, mapImage.height);
                    try {
                      context2d(canvas).putImageData(mapImage, 0, 0);
                      return await canvasToBlob(canvas, 'image/png');
                    } finally {
                      releaseCanvas(canvas);
                    }
                  }}
                />
              ) : null}
            </div>

            {pair.plan.mismatch && pair.sizeA && pair.sizeB ? (
              <Notice tone="warn" title={s.sizesDiffer(sizeText(pair.sizeA), sizeText(pair.sizeB))}>
                {s.sizesDifferNote}
              </Notice>
            ) : null}
            {lone ? (
              <Notice tone="warn">
                {images.a ? s.onlyInA(shown, b.pageCount) : s.onlyInB(shown, a.pageCount)}
              </Notice>
            ) : null}

            {lone ? (
              <div className="mx-auto w-full max-w-3xl">
                <PixelCanvas
                  image={lone}
                  label={images.a ? s.pageAltA(shown, a.file.name) : s.pageAltB(shown, b.file.name)}
                  className={PAPER}
                />
              </div>
            ) : values.view === 'side' ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Figure
                  image={images.a}
                  label={s.pageAltA(shown, a.file.name)}
                  caption={captionA}
                  missing={s.noPageA(shown)}
                />
                <Figure
                  image={images.b}
                  label={s.pageAltB(shown, b.file.name)}
                  caption={captionB}
                  missing={s.noPageB(shown)}
                />
              </div>
            ) : values.view === 'split' && images.a && images.b ? (
              <div className="mx-auto w-full max-w-3xl">
                <SplitView a={images.a} b={images.b} label={s.splitGroup(shown)} />
              </div>
            ) : mapImage && result ? (
              <figure className="mx-auto flex w-full max-w-3xl flex-col gap-2">
                <PixelCanvas
                  image={mapImage}
                  label={s.mapAlt(shown, formatNumber(result.changed, 0))}
                  className={PAPER}
                />
                <figcaption className="text-xs text-ink-faint">{s.highlightLegend}</figcaption>
              </figure>
            ) : (
              <Skeleton className="mx-auto aspect-[17/22] w-full max-w-3xl" />
            )}
          </div>
        )}
      </div>
    </Pane>
  );
}
