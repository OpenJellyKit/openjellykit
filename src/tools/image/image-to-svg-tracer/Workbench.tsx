'use client';

import { ChevronDown, Grid2x2, Image as ImageIcon, RotateCcw } from 'lucide-react';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { decodeBitmap, encodeCanvas, releaseCanvas, renderToCanvas } from '@/engines/image-canvas';
import { cx } from '@/lib/cx';
import { isAbortError } from '@/lib/errors';
import { assertCanvasTrustworthy, context2d, createCanvas, type CanvasLike } from '@/lib/files';
import { formatBytes, formatNumber } from '@/lib/format';
import { createWorkerClient, transfer } from '@/lib/worker';
import {
  Button,
  buttonClass,
  CopyButton,
  DownloadButton,
  ErrorNotice,
  FieldsForm,
  IconButton,
  LazyResultBar,
  Notice,
  Pane,
  Spinner,
  StandingResult,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useObjectUrl,
  useToolRuntime,
} from '@/ui';
import type { TraceResult } from './logic';
import { fields, type Options } from './options';
import { codeExcerpt, planWorkSize, svgName, type Size, type WorkSize } from './plan';
import { Stage, type StageView } from './Stage';
import { s } from './strings';
import type { TraceWorkerApi } from './trace.worker';

const worker = createWorkerClient<TraceWorkerApi>(
  () => new Worker(new URL('./trace.worker.ts', import.meta.url), { type: 'module' }),
);

const SVG_TYPE = 'image/svg+xml';

const VIEWS: readonly { value: StageView; label: string }[] = [
  { value: 'svg', label: s.viewSvg },
  { value: 'split', label: s.viewSplit },
  { value: 'side', label: s.viewSide },
  { value: 'outline', label: s.viewOutline },
];

/** Every setting but the mode, which is drawn by hand so that its three names never truncate. */
const { mode: _mode, ...controls } = fields;

type Picture = {
  /** The request it was opened for, so two of the same name and size are still told apart. */
  id: number;
  name: string;
  sample: boolean;
  /** Size of the file it came from. */
  bytes: number;
  /** The picture's own size, and the size it is traced at. */
  source: Size;
  work: WorkSize;
  /** The pixels that are traced, at the traced size. */
  pixels: Uint8ClampedArray;
  /** The same pixels as a PNG, for showing beside the trace. */
  preview: Blob;
  /** What the limits in meta.ts say about a file that is taken but large. */
  warning: string | null;
};

type Loaded = Omit<Picture, 'id'>;

type Job = { picture: Picture; values: Options; signal: AbortSignal };

/**
 * Reads the pixels to trace from `shown` drawn at the traced size, and keeps `shown` itself as a
 * PNG for the preview.
 */
async function capture(
  shown: CanvasLike,
  details: Pick<Loaded, 'name' | 'sample' | 'source' | 'work' | 'warning'>,
  bytes?: number,
): Promise<Loaded> {
  // Where the browser hands back other pixels than were drawn, tracing them would trace noise.
  assertCanvasTrustworthy();
  const { width, height } = details.work;
  const same = shown.width === width && shown.height === height;
  const traced = same ? shown : renderToCanvas(shown, { width, height });
  try {
    const pixels = context2d(traced).getImageData(0, 0, width, height).data;
    const preview = await encodeCanvas(shown, { type: 'image/png' });
    return { ...details, pixels, preview, bytes: bytes ?? preview.size };
  } finally {
    if (!same) releaseCanvas(traced);
  }
}

async function openFile(file: File, warning: string | null, signal: AbortSignal): Promise<Loaded> {
  const bitmap = await decodeBitmap(file, { signal });
  let shown: CanvasLike | null = null;
  try {
    const source = { width: bitmap.width, height: bitmap.height };
    const work = planWorkSize(source);
    // The preview never needs more pixels than the trace has.
    const scale = Math.min(1, work.width / source.width);
    shown = renderToCanvas(bitmap, {
      width: Math.max(1, Math.round(source.width * scale)),
      height: Math.max(1, Math.round(source.height * scale)),
    });
    return await capture(
      shown,
      { name: file.name, sample: false, source, work, warning },
      file.size,
    );
  } finally {
    bitmap.close();
    if (shown) releaseCanvas(shown);
  }
}

async function makeSample(): Promise<Loaded> {
  const { drawSample, SAMPLE_SIZE } = await import('./sample');
  const canvas = createCanvas(SAMPLE_SIZE.width, SAMPLE_SIZE.height);
  try {
    drawSample(context2d(canvas));
    const source = { ...SAMPLE_SIZE };
    return await capture(canvas, {
      name: s.sampleName,
      sample: true,
      source,
      work: planWorkSize(source),
      warning: null,
    });
  } finally {
    releaseCanvas(canvas);
  }
}

/** What the page asks the workbench to open: a file, or the sample when there is none. */
export type TraceRequest = { id: number; file: File | null };

export type WorkbenchProps = {
  request: TraceRequest;
  /** Where files come in. It belongs to the page, which is there before this code is. */
  dropzone: ReactNode;
  /** Asks the page for the sample again. */
  onSample: () => void;
};

/** Everything that happens once there is a picture: the trace, its preview, settings and result. */
export function Workbench({ request, dropzone, onSample }: WorkbenchProps) {
  const { values, set, patch, reset, pristine } = useFieldValues(fields);
  const { checkFile, warnFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [picture, setPicture] = useState<Picture | null>(null);
  /** The request whose picture has been opened, or has failed to open. */
  const [settled, setSettled] = useState(0);
  const [failure, setFailure] = useState<{ of: number; error: unknown } | null>(null);
  const [trace, setTrace] = useState<{ of: number; result: TraceResult } | null>(null);
  const [tracing, setTracing] = useState(false);
  const [view, setView] = useState<StageView>('svg');
  const [checker, setChecker] = useState(true);
  const [split, setSplit] = useState(50);
  const [codeOpen, setCodeOpen] = useState(false);
  const wanted = useRef<Job | null>(null);
  const pumping = useRef(false);
  const pictureAbort = useRef<AbortController | null>(null);

  // Decided from the size alone: a file over the tool's limit is never decoded.
  const refusal = useMemo(
    () => (request.file ? checkFile(request.file) : null),
    [request, checkFile],
  );
  const loading = !refusal && settled !== request.id;
  // Only what went wrong with the picture now asked for is worth showing.
  const error = refusal ?? (failure?.of === request.id ? failure.error : null);

  // Opens what the page asked for, and again whenever it asks for something else. The picture on
  // the stage stays until the new one is ready.
  useEffect(() => {
    if (refusal) return;
    const controller = new AbortController();
    const { signal } = controller;
    const { id, file } = request;
    (file ? openFile(file, warnFile(file), signal) : makeSample()).then(
      (made) => {
        if (signal.aborted) return;
        setPicture({ ...made, id });
        setSettled(id);
      },
      (caught: unknown) => {
        if (signal.aborted || isAbortError(caught)) return;
        setFailure({ of: id, error: caught });
        setSettled(id);
      },
    );
    return () => controller.abort();
  }, [request, refusal, warnFile]);

  /**
   * Traces what was last asked for, one run at a time. Settings that change while a run is under
   * way wait for it and then run once, with the newest values: a trace takes a fraction of a
   * second, and stopping the worker to start another would take longer than letting it finish.
   */
  const pump = useEffectEvent(async () => {
    if (pumping.current) return;
    pumping.current = true;
    setTracing(true);
    try {
      while (wanted.current) {
        const job = wanted.current;
        wanted.current = null;
        if (job.signal.aborted) continue;
        const { pixels, work, source, id } = job.picture;
        try {
          // A copy goes to the worker, so the picture's own pixels are there for the next run.
          const data = pixels.slice();
          const input = {
            data,
            width: work.width,
            height: work.height,
            sourceWidth: source.width,
            sourceHeight: source.height,
            unit: work.unit,
          };
          const result = await worker.run(
            (api) => api.trace(transfer(input, [data.buffer]), job.values),
            job.signal,
          );
          if (job.signal.aborted) continue;
          setTrace({ of: id, result });
        } catch (caught) {
          if (!job.signal.aborted && !isAbortError(caught)) setFailure({ of: id, error: caught });
        }
      }
    } finally {
      pumping.current = false;
      setTracing(false);
    }
  });

  // A run is stopped only when its picture is replaced or the page is left.
  useEffect(() => {
    const controller = new AbortController();
    pictureAbort.current = controller;
    return () => controller.abort();
  }, [picture]);

  const key = JSON.stringify(values);
  useEffect(() => {
    if (!picture || !pictureAbort.current) return;
    wanted.current = {
      picture,
      values: JSON.parse(key) as Options,
      signal: pictureAbort.current.signal,
    };
    void pump();
  }, [picture, key]);

  const result = picture && trace?.of === picture.id ? trace.result : null;
  const svgBlob = useMemo(
    () => (result ? new Blob([result.svg], { type: SVG_TYPE }) : null),
    [result],
  );
  const svgUrl = useObjectUrl(svgBlob);
  const originalUrl = useObjectUrl(picture?.preview);
  const excerpt = useMemo(
    () => (result && codeOpen ? codeExcerpt(result.svg) : null),
    [result, codeOpen],
  );

  const filename = picture ? svgName(picture.name) : '';
  const size = result ? formatBytes(result.bytes) : '';
  const headline = s.ready;
  const detail = result ? s.readyDetail(result.paths, result.colors.length, size) : '';
  const ready = picture && result && svgUrl && originalUrl;

  return (
    <ToolLayout className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] md:grid-rows-[auto_1fr] md:items-start lg:grid-cols-[minmax(0,1fr)_minmax(0,21rem)]">
      <div className="flex min-w-0 flex-col gap-4 md:col-start-1 md:row-start-1">
        {dropzone}
        {error ? <ErrorNotice error={error} /> : null}
        {/* A dropped picture is on its way in; the one on the stage stays until it is. */}
        {loading && picture ? (
          <p role="status" className="flex items-center gap-2 text-sm text-ink-soft">
            <Spinner />
            {s.opening}
          </p>
        ) : null}
        {picture?.warning ? (
          <Notice tone="warn" role="status" title={s.warningTitle}>
            {picture.warning}
          </Notice>
        ) : null}

        <Pane
          title={s.preview}
          flush
          actions={
            picture && !picture.sample ? (
              <IconButton
                label={s.trySample}
                caption={s.trySampleWord}
                icon={<ImageIcon aria-hidden="true" />}
                onClick={onSample}
              />
            ) : null
          }
          footer={
            picture ? (
              <>
                <span className="min-w-0 break-words" data-trace-source="">
                  {picture.sample
                    ? s.sampleNote
                    : s.sourceFooter(
                        picture.name,
                        formatNumber(picture.source.width, 0),
                        formatNumber(picture.source.height, 0),
                      )}
                </span>
                {picture.sample ? null : (
                  <span>
                    {s.tracedAt(
                      formatNumber(picture.work.width, 0),
                      formatNumber(picture.work.height, 0),
                    )}
                  </span>
                )}
              </>
            ) : undefined
          }
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-2 py-1.5">
            <Choices label={s.view} value={view} options={VIEWS} onChange={setView} />
            <div className="ml-auto flex items-center gap-2">
              {tracing && ready ? (
                <span role="status" className="flex items-center gap-1.5 text-xs text-ink-faint">
                  <Spinner />
                  {s.tracing}
                </span>
              ) : null}
              <IconButton
                label={s.checker}
                caption={s.checkerWord}
                icon={<Grid2x2 aria-hidden="true" />}
                aria-pressed={checker}
                className={cx(
                  'border border-transparent',
                  // The state is boxed as well as tinted: not told by color alone.
                  checker && 'border-accent-line! bg-accent-soft! text-accent-text!',
                )}
                onClick={() => setChecker((on) => !on)}
              />
            </div>
          </div>
          {ready ? (
            <Stage
              view={view}
              checker={checker}
              name={picture.name}
              originalUrl={originalUrl}
              svgUrl={svgUrl}
              outline={result.outline}
              paths={result.paths}
              width={result.width}
              height={result.height}
              split={split}
              onSplit={setSplit}
            />
          ) : (
            <div
              role="status"
              className="flex min-h-72 items-center justify-center gap-2 text-sm text-ink-soft"
            >
              {error ? null : (
                <>
                  <Spinner />
                  {picture ? s.tracing : s.drawingSample}
                </>
              )}
            </div>
          )}
        </Pane>
        {result && result.paths === 0 ? (
          <Notice tone="warn" role="status" title={s.nothingTitle}>
            {values.mode === 'bw' ? s.nothingBw : s.nothingColor}
          </Notice>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-col gap-4 md:col-start-2 md:row-span-2 md:row-start-1">
        <Pane
          title={s.settings}
          actions={
            <IconButton
              label={s.reset}
              caption={s.reset}
              icon={<RotateCcw aria-hidden="true" />}
              disabled={pristine}
              onClick={reset}
            />
          }
        >
          <div className="flex flex-col gap-4">
            <Choices
              label={s.mode}
              showLabel
              value={values.mode}
              options={fields.mode.options}
              onChange={(mode) => set('mode', mode)}
            />
            <FieldsForm
              fields={controls}
              values={values}
              onChange={(key, value) => patch({ [key]: value })}
              layout="stack"
            />
          </div>
        </Pane>

        {result ? <Stats result={result} original={picture?.bytes ?? 0} /> : null}
      </div>

      <div className="flex min-w-0 flex-col gap-4 md:col-start-1 md:row-start-2">
        {picture && result ? (
          <>
            <LazyResultBar
              status="done"
              label={s.resultLabel}
              headline={headline}
              detail={detail}
              text={{
                value: result.svg,
                filename,
                mime: SVG_TYPE,
                copyLabel: s.copyResult,
              }}
              next={runtime?.next}
              // The sample is traced on arrival: it has this until the bar's code is fetched.
              fallback={
                <StandingResult headline={headline} detail={detail} name={filename}>
                  <DownloadButton
                    filename={filename}
                    content={result.svg}
                    type={SVG_TYPE}
                    label={s.save}
                    what={s.saveNamed(filename)}
                    variant="primary"
                    size="lg"
                  />
                </StandingResult>
              }
            />

            <Pane title={s.codeTitle} flush>
              <div className="flex flex-wrap items-center gap-2 p-3">
                <DownloadButton
                  filename={filename}
                  content={result.svg}
                  type={SVG_TYPE}
                  label={s.download}
                  what={s.downloadNamed(filename)}
                  size="md"
                />
                <CopyButton text={result.svg} label={s.copySvg} size="md" />
                <Button
                  variant="ghost"
                  size="md"
                  aria-expanded={codeOpen}
                  icon={
                    <ChevronDown
                      aria-hidden="true"
                      className={cx('glide', codeOpen && 'rotate-180')}
                    />
                  }
                  className="ml-auto"
                  onClick={() => setCodeOpen((isOpen) => !isOpen)}
                >
                  {codeOpen ? s.hideCode : s.showCode}
                </Button>
              </div>
              {excerpt ? (
                <>
                  <pre
                    tabIndex={0}
                    aria-label={s.codeLabel}
                    data-trace-code=""
                    className="max-h-72 scrollbar-slim overflow-auto border-t border-line p-3 font-mono text-[13px] leading-relaxed break-all whitespace-pre-wrap text-ink"
                  >
                    {excerpt.text}
                  </pre>
                  {excerpt.cut ? (
                    <p className="border-t border-line px-3 py-2 text-xs text-ink-faint">
                      {s.codeCut(formatBytes(excerpt.text.length), size)}
                    </p>
                  ) : null}
                </>
              ) : null}
            </Pane>
          </>
        ) : null}
      </div>

      <p role="status" className="sr-only">
        {result ? s.announce(result.paths, result.colors.length, size) : ''}
      </p>
    </ToolLayout>
  );
}

/**
 * A row of choices of which one is on. Unlike the kit's segmented control it wraps, so on a
 * narrow phone a long name moves to the next line and is not cut short.
 */
function Choices<V extends string>({
  label,
  showLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  showLabel?: boolean;
  value: V;
  options: readonly { value: V; label: string }[];
  onChange: (value: V) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-col gap-1.5">
      {showLabel ? (
        <span aria-hidden="true" className="text-[13px] font-medium text-ink">
          {label}
        </span>
      ) : null}
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={buttonClass(
                'secondary',
                'sm',
                // The one that is on is boxed as well as tinted: not told by color alone.
                cx(active && 'border-accent-line! bg-accent-soft! text-accent-text!'),
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** What the trace came to: how many paths and colors, and how its size compares. */
function Stats({ result, original }: { result: TraceResult; original: number }) {
  const rows: { label: string; value: string; key: string }[] = [
    { key: 'paths', label: s.statPaths, value: formatNumber(result.paths, 0) },
    { key: 'colors', label: s.statColors, value: formatNumber(result.colors.length, 0) },
    { key: 'nodes', label: s.statNodes, value: formatNumber(result.nodes, 0) },
    { key: 'size', label: s.statSize, value: formatBytes(result.bytes) },
    { key: 'original', label: s.statOriginal, value: formatBytes(original) },
  ];
  return (
    <Pane title={s.stats}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        {rows.map((row) => (
          <div key={row.key} className="flex min-w-0 flex-col gap-0.5">
            <dt className="label-caps">{row.label}</dt>
            <dd data-trace-stat={row.key} className="font-mono text-sm text-ink tabular">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      {result.colors.length > 0 ? (
        <ul aria-label={s.colorsUsed} className="mt-3 flex flex-wrap gap-1.5">
          {result.colors.map((hex) => (
            <li
              key={hex}
              title={hex}
              className="flex items-center gap-1.5 rounded-md border border-line bg-sunken/60 py-0.5 pr-1.5 pl-0.5 font-mono text-2xs text-ink-soft"
            >
              <span
                aria-hidden="true"
                className="size-4 rounded-sm border border-field"
                style={{ background: hex }}
              />
              {hex}
            </li>
          ))}
        </ul>
      ) : null}
      {original > 0 && result.bytes > 0 ? (
        <p className="mt-3 text-xs text-ink-faint">
          {s.sizeChange(formatNumber((result.bytes / original) * 100, 0))}
        </p>
      ) : null}
      {result.background ? (
        <p className="mt-1 text-xs text-ink-faint" data-trace-background="">
          {s.backgroundRemoved(result.background)}
        </p>
      ) : null}
    </Pane>
  );
}
