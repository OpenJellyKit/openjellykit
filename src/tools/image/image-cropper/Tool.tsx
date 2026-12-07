'use client';

import {
  ArrowLeftRight,
  Check,
  FlipHorizontal2,
  FlipVertical2,
  ImageUp,
  RotateCcw,
  RotateCw,
  Undo2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  decodeBitmap,
  ENCODE_INFO,
  encodeCanvas,
  maxCanvasPixels,
  releaseCanvas,
  renderToCanvas,
  sniffBlob,
  type EncodeType,
  type ImageFormat,
} from '@/engines/image-canvas';
import { keepFormatType, resolveOutputType } from '@/engines/image-output';
import { cx } from '@/lib/cx';
import { isAbortError, ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import {
  Button,
  buttonClass,
  Dropzone,
  EmptyState,
  ErrorNotice,
  IconButton,
  LazyResultBar,
  Notice,
  NumberInput,
  Pane,
  preloadResultBar,
  Select,
  Slider,
  Spinner,
  ToolLayout,
  useDebouncedValue,
  useFieldValues,
  useInputLimits,
  useToolFileTarget,
  useToolRuntime,
} from '@/ui';
import { useEncodeTypes, useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import {
  aspectRatio,
  aspectTerms,
  checkPicture,
  clampRect,
  croppedName,
  describeAspect,
  describeChange,
  fitAspect,
  fullRect,
  mirrorOrientation,
  mirrorRect,
  orientedSize,
  planExport,
  setRectField,
  swapAspect,
  turnOrientation,
  turnRect,
  UPRIGHT,
  type Orientation,
  type Rect,
  type RectField,
} from './logic';
import { fields as allFields } from './options';
import { Stage } from './Stage';
import { s } from './strings';

/** The format each choice writes (a "keep" choice is not one), for offering only those. */
const TYPE_OF = { same: null, png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' } as const;
/** "Same as original" stays the starting choice. */
const PREFERRED: readonly string[] = [];
const NO_TYPES: readonly EncodeType[] = [];

type Picture = {
  /** Counts the pictures opened, so two of the same name and size are still told apart. */
  id: number;
  bitmap: ImageBitmap;
  name: string;
  format: ImageFormat | null;
  animated: boolean;
  /** What the limits in meta.ts say about a file that is taken but large. */
  warning: string | null;
};

type View = { orientation: Orientation; rect: Rect };

const NO_VIEW: View = { orientation: UPRIGHT, rect: { x: 0, y: 0, width: 1, height: 1 } };

export default function ImageCropper() {
  const format = useWritableFormat(allFields, 'format', TYPE_OF, PREFERRED);
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!format.fields) return null;
  return (
    <div className="flex flex-col gap-4">
      <WritableFormatNotice format={format} />
      <Cropper fields={format.fields} />
    </div>
  );
}

function Cropper({ fields }: { fields: typeof allFields }) {
  const { values, set, patch } = useFieldValues(fields);
  // What "Reset" returns the shape to: the route's own start, a preset's on a preset route.
  const [startAspect] = useState(() => ({ aspect: values.aspect, swapped: values.swapped }));
  const { checkFile, warnFile } = useInputLimits();
  const runtime = useToolRuntime();
  const writable = useEncodeTypes() ?? NO_TYPES;
  const [picture, setPicture] = useState<Picture | null>(null);
  const [view, setView] = useState<View>(NO_VIEW);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [said, setSaid] = useState('');
  const loadAbort = useRef<AbortController | null>(null);
  const opened = useRef(0);

  useEffect(() => () => picture?.bitmap.close(), [picture]);
  useEffect(
    () => () => {
      loadAbort.current?.abort();
      loadAbort.current = null;
    },
    [],
  );

  const ratio = aspectRatio(values);

  /** Opens whatever `make` decodes, unless another picture was asked for meanwhile. */
  async function load(make: (signal: AbortSignal) => Promise<Omit<Picture, 'id'>>) {
    loadAbort.current?.abort();
    const controller = new AbortController();
    loadAbort.current = controller;
    setLoading(true);
    setError(null);
    // A picture is on its way: a result is likely, so the bar that will hold it is fetched now.
    preloadResultBar();
    try {
      const made = await make(controller.signal);
      if (controller.signal.aborted) {
        made.bitmap.close();
        return;
      }
      try {
        checkPicture(made.bitmap);
      } catch (refusal) {
        made.bitmap.close();
        throw refusal;
      }
      opened.current += 1;
      setPicture({ ...made, id: opened.current });
      setView({ orientation: UPRIGHT, rect: fitAspect(fullRect(made.bitmap), made.bitmap, ratio) });
      setSaid('');
    } catch (caught) {
      if (!controller.signal.aborted && !isAbortError(caught)) setError(caught);
    } finally {
      if (loadAbort.current === controller) {
        loadAbort.current = null;
        setLoading(false);
      }
    }
  }

  function open(file: File | undefined) {
    if (!file) return;
    // Decided from the size alone: a file over the tool's limit is never decoded.
    const refusal = checkFile(file);
    if (refusal) {
      setError(refusal);
      return;
    }
    void load(async (signal) => {
      const [bitmap, sniffed] = await Promise.all([
        decodeBitmap(file, { signal }),
        sniffBlob(file).catch(() => null),
      ]);
      return {
        bitmap,
        name: file.name,
        format: sniffed?.format ?? null,
        animated: sniffed?.animated ?? false,
        warning: warnFile(file),
      };
    });
  }

  function openSample() {
    void load(async () => {
      const { drawSample, SAMPLE_SIZE } = await import('./sample');
      const canvas = document.createElement('canvas');
      canvas.width = SAMPLE_SIZE.width;
      canvas.height = SAMPLE_SIZE.height;
      try {
        const context = canvas.getContext('2d');
        if (!context) throw new ToolError(s.noDrawing);
        drawSample(context);
        const bitmap = await createImageBitmap(canvas);
        return { bitmap, name: s.sampleName, format: 'png', animated: false, warning: null };
      } finally {
        releaseCanvas(canvas);
      }
    });
  }

  // With a picture open there is no drop area on the page, and a pasted or dropped file still
  // has to land somewhere: it replaces the picture.
  useToolFileTarget({
    accept: runtime?.files?.accept,
    multiple: false,
    disabled: !picture,
    receive: ([file]) => open(file),
  });

  // The result bar makes the file ahead of a tap on a phone. Not while a drag is under way.
  const key = picture
    ? [
        picture.id,
        view.rect.x,
        view.rect.y,
        view.rect.width,
        view.rect.height,
        view.orientation.quarters,
        Number(view.orientation.flipH),
        Number(view.orientation.flipV),
        values.format,
        values.quality,
      ].join(' ')
    : '';
  const settled = useDebouncedValue(key, 250);

  if (!picture) {
    return (
      <ToolLayout>
        <Dropzone
          accept={runtime?.files?.accept ?? ['image/*']}
          multiple={false}
          title={s.dropTitle}
          hint={s.dropHint}
          disabled={loading}
          onFiles={([file]) => open(file)}
        />
        <EmptyState
          icon={loading ? <Spinner /> : <ImageUp aria-hidden="true" />}
          title={loading ? s.opening : s.emptyTitle}
          actions={
            <Button onClick={openSample} disabled={loading}>
              {s.useSample}
            </Button>
          }
        >
          {s.emptyHint}
        </EmptyState>
        <p role="status" className="sr-only">
          {loading ? s.opening : ''}
        </p>
        {error ? <ErrorNotice error={error} /> : null}
      </ToolLayout>
    );
  }

  const { bitmap } = picture;
  const { orientation, rect } = view;
  const bounds = orientedSize(bitmap, orientation);
  const plan = planExport(rect, bitmap, orientation, maxCanvasPixels());
  const type = outputType(values.format, picture.format, writable);
  const lossy = ENCODE_INFO[type].lossy;
  const filename = croppedName(picture.name, type);
  const dimensions = s.dimensions(formatNumber(plan.width, 0), formatNumber(plan.height, 0));
  const terms = aspectTerms(values);
  const turnedTerms = aspectTerms(swapAspect(values));
  const canSwap = terms !== null && terms[0] !== terms[1];
  const start = fitAspect(fullRect(bitmap), bitmap, aspectRatio(startAspect));
  const untouched =
    orientation.quarters === 0 &&
    !orientation.flipH &&
    !orientation.flipV &&
    values.aspect === startAspect.aspect &&
    values.swapped === startAspect.swapped &&
    sameRect(rect, start);

  function chooseAspect(aspect: typeof values.aspect) {
    if (aspect === values.aspect) return;
    const next = { aspect, swapped: false };
    patch(next);
    setView({ orientation, rect: fitAspect(rect, bounds, aspectRatio(next)) });
  }

  function swap() {
    const next = swapAspect(values);
    patch(next);
    setView({ orientation, rect: fitAspect(rect, bounds, aspectRatio(next)) });
  }

  function turn(direction: 1 | -1) {
    const moved = turnRect(rect, bounds, direction);
    // The selection keeps its pixels, so a locked shape turns with it: 16:9 becomes 9:16.
    patch(swapAspect(values));
    setView({
      orientation: turnOrientation(orientation, direction),
      rect: clampRect(moved.rect, moved.bounds),
    });
    setSaid(s.turned(moved.bounds.width, moved.bounds.height));
  }

  function mirror(axis: 'h' | 'v') {
    setView({
      orientation: mirrorOrientation(orientation, axis),
      rect: mirrorRect(rect, bounds, axis),
    });
    setSaid(s.mirrored);
  }

  function reset() {
    patch(startAspect);
    setView({ orientation: UPRIGHT, rect: start });
    setSaid(s.wasReset);
  }

  function edit(field: RectField, value: number) {
    setView({ orientation, rect: setRectField(rect, field, value, bounds, ratio) });
  }

  /** The selection as a file: cut from the picture's own pixels, then turned and mirrored. */
  async function makeFile(): Promise<Blob> {
    const piece = await createImageBitmap(
      bitmap,
      plan.piece.x,
      plan.piece.y,
      plan.piece.width,
      plan.piece.height,
    );
    let canvas: ReturnType<typeof renderToCanvas> | null = null;
    try {
      canvas = renderToCanvas(piece, {
        width: plan.width,
        height: plan.height,
        rotate: plan.rotate,
        flipH: plan.flipH,
        flipV: plan.flipV,
        // At full size every pixel lands on a pixel: copy them, do not blend them.
        smoothing: plan.reduced,
        background: type === 'image/jpeg' ? '#ffffff' : undefined,
      });
      return await encodeCanvas(canvas, { type, quality: values.quality });
    } finally {
      piece.close();
      if (canvas) releaseCanvas(canvas);
    }
  }

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] lg:items-start">
      <div className="flex min-w-0 flex-col gap-4">
        {error ? <ErrorNotice error={error} /> : null}
        {/* A pasted or dropped picture is on its way in; the one on the stage stays until it is. */}
        {loading ? (
          <p role="status" className="flex items-center gap-2 text-sm text-ink-soft">
            <Spinner />
            {s.opening}
          </p>
        ) : null}
        {picture.warning ? (
          <Notice tone="warn" role="status" title={s.warningTitle}>
            {picture.warning}
          </Notice>
        ) : null}
        <Pane
          title={s.picture}
          flush
          actions={
            <IconButton
              label={s.removeImage}
              icon={<X aria-hidden="true" />}
              onClick={() => {
                loadAbort.current?.abort();
                loadAbort.current = null;
                setLoading(false);
                setPicture(null);
                setView(NO_VIEW);
                setError(null);
              }}
            />
          }
          footer={
            <span className="truncate">
              {s.sourceFooter(picture.name, bounds.width, bounds.height)}
            </span>
          }
        >
          <div
            role="group"
            aria-label={s.aspect}
            className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-2.5"
          >
            {fields.aspect.options.map((option) => {
              const active = option.value === values.aspect;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => chooseAspect(option.value)}
                  className={buttonClass(
                    'secondary',
                    'sm',
                    cx(
                      'font-mono tabular',
                      active && 'border-accent-line! bg-accent-soft! text-accent-text!',
                    ),
                  )}
                >
                  {active ? <Check aria-hidden="true" className="-ml-0.5 size-3.5" /> : null}
                  <span>
                    {/* A shape turned on its side is called by the name it now has. */}
                    {active && terms ? s.ratio(terms[0], terms[1]) : option.label}
                  </span>
                </button>
              );
            })}
            <IconButton
              className="ml-auto"
              label={
                canSwap && turnedTerms
                  ? s.swapAspectLabel(s.ratio(turnedTerms[0], turnedTerms[1]))
                  : s.swapAspect
              }
              caption={s.swapAspect}
              icon={<ArrowLeftRight aria-hidden="true" />}
              disabled={!canSwap}
              onClick={swap}
            />
          </div>

          <Stage
            bitmap={bitmap}
            name={picture.name}
            orientation={orientation}
            rect={rect}
            ratio={ratio}
            onChange={(next) => setView({ orientation, rect: next })}
            onAnnounce={setSaid}
            onError={setError}
          />

          <div
            role="group"
            aria-label={s.adjust}
            className="flex flex-wrap items-center gap-1 border-t border-line px-2 py-1.5"
          >
            <IconButton
              label={s.rotateLeft}
              caption={s.rotateLeftWord}
              icon={<RotateCcw aria-hidden="true" />}
              onClick={() => turn(-1)}
            />
            <IconButton
              label={s.rotateRight}
              caption={s.rotateRightWord}
              icon={<RotateCw aria-hidden="true" />}
              onClick={() => turn(1)}
            />
            <span aria-hidden="true" className="mx-1 h-5 w-px bg-line" />
            <IconButton
              label={s.flipHorizontal}
              caption={s.flipHorizontalWord}
              icon={<FlipHorizontal2 aria-hidden="true" />}
              onClick={() => mirror('h')}
            />
            <IconButton
              label={s.flipVertical}
              caption={s.flipVerticalWord}
              icon={<FlipVertical2 aria-hidden="true" />}
              onClick={() => mirror('v')}
            />
            <IconButton
              className="ml-auto"
              label={s.reset}
              caption={s.resetWord}
              icon={<Undo2 aria-hidden="true" />}
              disabled={untouched}
              onClick={reset}
            />
          </div>
        </Pane>

        {picture.animated ? <Notice tone="info">{s.animatedNote}</Notice> : null}
        {plan.reduced ? (
          <Notice tone="warn" role="status">
            {s.reducedNote(plan.width, plan.height, formatNumber(maxCanvasPixels() / 1e6, 1))}
          </Notice>
        ) : null}

        <LazyResultBar
          status="done"
          label={s.resultLabel}
          headline={s.ready}
          detail={s.readyDetail(dimensions, ENCODE_INFO[type].label)}
          image={{ filename, blob: makeFile, version: settled }}
          next={runtime?.next}
        />
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <Pane title={s.selectionTitle}>
          <div className="grid grid-cols-2 gap-3">
            <NumberInput
              label={s.x}
              value={rect.x}
              min={0}
              max={bounds.width - rect.width}
              step={1}
              unit={s.px}
              onChange={(value) => edit('x', value)}
            />
            <NumberInput
              label={s.y}
              value={rect.y}
              min={0}
              max={bounds.height - rect.height}
              step={1}
              unit={s.px}
              onChange={(value) => edit('y', value)}
            />
            <NumberInput
              label={s.width}
              value={rect.width}
              min={1}
              max={bounds.width}
              step={1}
              unit={s.px}
              onChange={(value) => edit('width', value)}
            />
            <NumberInput
              label={s.height}
              value={rect.height}
              min={1}
              max={bounds.height}
              step={1}
              unit={s.px}
              onChange={(value) => edit('height', value)}
            />
          </div>
          <p className="mt-3 text-xs text-ink-faint">{s.numbersHelp}</p>
        </Pane>

        <Pane title={s.output}>
          <div className="flex flex-col gap-4">
            <div>
              <p className="font-mono text-xl font-medium text-ink tabular">{dimensions}</p>
              <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[13px]">
                <dt className="text-ink-faint">{s.outputAspect}</dt>
                <dd className="font-mono text-ink-soft tabular">
                  {describeAspect(plan.width, plan.height)}
                </dd>
                <dt className="text-ink-faint">{s.outputChange}</dt>
                <dd className="font-mono text-ink-soft tabular">{describeChange(rect, bounds)}</dd>
              </dl>
            </div>
            <Select
              label={s.saveAs}
              value={values.format}
              options={fields.format.options}
              onChange={(value) => set('format', value)}
            />
            {lossy ? (
              <Slider
                label={s.quality}
                value={values.quality}
                min={1}
                max={100}
                step={1}
                hint={s.qualityHelp}
                onChange={(value) => set('quality', value)}
              />
            ) : (
              <p className="text-xs text-ink-faint">{s.losslessNote}</p>
            )}
          </div>
        </Pane>
      </div>

      <p role="status" className="sr-only">
        {said}
      </p>
    </ToolLayout>
  );
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/** The format the choice writes here. A choice this browser cannot write is never on offer. */
function outputType(
  choice: keyof typeof TYPE_OF,
  source: ImageFormat | null,
  writable: readonly EncodeType[],
): EncodeType {
  try {
    return resolveOutputType(choice, source, writable);
  } catch {
    return keepFormatType(source, writable);
  }
}
