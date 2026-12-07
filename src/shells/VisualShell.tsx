'use client';

import { Download, ImageUp, RotateCcw, X } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { downloadBlob } from '@/lib/download';
import { isAbortError, ToolError } from '@/lib/errors';
import type { Fields, FieldValues } from '@/lib/fields';
import {
  MAX_CANVAS_SIDE,
  maxCanvasPixels,
  releaseCanvas,
  SMALL_CANVAS_PIXELS,
  type CanvasImageType as EncodeType,
} from '@/lib/files';
import { limitStrings } from '@/strings/limits';
import { s } from '@/strings/shells/visual';
import { useEncodeTypes } from '@/ui/image-formats';
import {
  Button,
  CopyButton,
  Dropzone,
  EmptyState,
  DownloadButton,
  ErrorNotice,
  FieldsForm,
  FileName,
  IconButton,
  LazyResultBar,
  StandingResult,
  Notice,
  Pane,
  preloadResultBar,
  toast,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
  type SaveAlternative,
} from '@/ui';

export type CanvasSize = { width: number; height: number };

export type CanvasEnvironment = CanvasSize & {
  /** The image the person supplied, when the tool has a `source`. */
  source: ImageBitmap | null;
  /** Aborted when a newer paint starts or the tool unmounts. */
  signal?: AbortSignal;
};

export type ImageFormat = 'png' | 'jpeg' | 'webp';

export type VisualCanvas<F extends Fields> = {
  /** Pixel dimensions of the artwork for the current values. */
  size: (values: FieldValues<F>, source: ImageBitmap | null) => CanvasSize;
  /** Paints the artwork. The canvas is already sized and cleared. */
  draw: (
    context: CanvasRenderingContext2D,
    values: FieldValues<F>,
    environment: CanvasEnvironment,
  ) => void | Promise<void>;
  /** Download name without extension, or a function of the values. */
  filename?: string | ((values: FieldValues<F>) => string);
  /** Formats offered for download. Default ['png']. */
  formats?: readonly ImageFormat[];
  /** Describes the artwork for screen readers. */
  alt?: string | ((values: FieldValues<F>) => string);
  /**
   * True when `draw` reads the canvas back (`getImageData`) on every paint.
   * The canvas is then kept in memory rather than on the graphics card, so
   * each read is a copy instead of a stall while a slider is dragged.
   */
  readsPixels?: boolean;
};

export type VisualCode = {
  label: string;
  text: string;
  /** Offer a download with this file name as well as copy. */
  filename?: string;
};

export type VisualExport = {
  label: string;
  filename: string;
  /** Builds the file when clicked. Return a string for text formats such as SVG. */
  build: () => Blob | string | Promise<Blob | string>;
  mime?: string;
};

export type VisualShellProps<F extends Fields> = {
  /** The controls, as a module-level constant. */
  fields: F;
  /**
   * Values the controls start from instead of the fields' defaults. On a
   * preset route the preset's values are applied on top of these, and
   * whatever the address holds on top of that.
   */
  initialValues?: Partial<FieldValues<F>>;
  /** A canvas preview with image export. Provide this or `preview`. */
  canvas?: VisualCanvas<F>;
  /** A DOM preview, for things CSS draws: gradients, shadows, layouts. */
  preview?: (values: FieldValues<F>) => ReactNode;
  /** Lets the person supply an image to work on. Only used with `canvas`. */
  source?: {
    /** Leave it out when meta.ts declares `accepts`: the shell uses that list. */
    accept?: readonly string[];
    /** Show an empty state until an image is chosen. Default true. */
    required?: boolean;
    title?: string;
    hint?: string;
    /**
     * Turns the chosen file into a picture. The default is the browser's own decoder, which cannot
     * open HEIC outside Safari. A tool whose `accepts` takes HEIC passes `decodeBitmap` from
     * `@/engines/image-canvas`, which opens it in every browser (and so lists the HEIF engine among
     * what the tool needs offline; the default keeps a tool that never sees HEIC from claiming it).
     */
    decode?: (file: File, options?: { signal?: AbortSignal }) => Promise<ImageBitmap>;
  };
  /** Copyable text results: CSS, markup, a data URL. */
  code?: (values: FieldValues<F>) => VisualCode[];
  /** Extra downloads beyond the canvas formats, e.g. SVG. */
  exports?: (values: FieldValues<F>) => VisualExport[];
  /** Extra content under the preview and its buttons: warnings, tips. */
  footer?: (values: FieldValues<F>) => ReactNode;
  /**
   * What the result bar says was made, when the tool can say more than
   * "Image ready": "QR code for example.com". Called with the values.
   */
  headline?: (values: FieldValues<F>) => string;
  /** Keep the controls in the URL hash so a design can be shared. Default 'hash'. */
  persist?: 'hash' | 'none';
  controlsTitle?: string;
  previewTitle?: string;
};

const MIME: Record<ImageFormat, EncodeType> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};
const EXTENSION: Record<ImageFormat, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' };
/** What a format is called on its button. Names of formats, not language. */
const FORMAT_NAME: Record<ImageFormat, string> = {
  png: 'PNG',
  jpeg: 'JPG',
  webp: s.webp,
};

/**
 * Shell for visual tools: a live preview next to its controls, with export.
 * Use `canvas` for anything that ends up as an image, `preview` for things the
 * browser renders with CSS.
 *
 * Under the preview is the result bar. For a canvas: Save (the first format;
 * the other formats and the extra exports are under the caret beside it),
 * Copy where the browser can put a picture on the clipboard, and Share where
 * it can share one. For a CSS preview: Save, Copy and Share for the first
 * code snippet.
 */
export function VisualShell<F extends Fields>({
  fields,
  initialValues,
  canvas,
  preview,
  source,
  code,
  exports,
  footer,
  headline,
  persist = 'hash',
  controlsTitle = s.controlsTitle,
  previewTitle = s.previewTitle,
}: VisualShellProps<F>) {
  const { values, set, reset, pristine } = useFieldValues(fields, { persist, initialValues });
  // Asked only where a format some browsers cannot write is on offer.
  const writable = useEncodeTypes(canvas?.formats?.includes('webp') ?? false);
  const runtime = useToolRuntime();
  const { checkFile, warnFile } = useInputLimits();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  // Said of the source image, so it goes when the image does.
  const [warning, setWarning] = useState<string | null>(null);
  // Counts finished paintings. The result bar makes the picture's file anew for each.
  const [painted, setPainted] = useState(0);

  const needsSource = Boolean(canvas && source && source.required !== false);
  const waitingForSource = needsSource && !bitmap;
  const hasCanvas = Boolean(canvas) && !waitingForSource;
  const size = hasCanvas ? canvas!.size(values, bitmap) : null;
  const width = size ? Math.max(1, Math.round(size.width)) : 0;
  const height = size ? Math.max(1, Math.round(size.height)) : 0;
  // Avoid allocating an oversized GPU backing store before `draw` validates and throws.
  const oversized =
    width > MAX_CANVAS_SIDE ||
    height > MAX_CANVAS_SIDE ||
    (width * height > SMALL_CANVAS_PIXELS && width * height > maxCanvasPixels());
  const surfaceWidth = oversized ? 1 : width;
  const surfaceHeight = oversized ? 1 : height;

  const paint = useEffectEvent(async (signal: AbortSignal) => {
    const element = canvasRef.current;
    if (!canvas || !element || signal.aborted) return;
    try {
      if (element.width !== surfaceWidth) element.width = surfaceWidth;
      if (element.height !== surfaceHeight) element.height = surfaceHeight;
      // Settled by the first call for the life of the element; later calls return the same context.
      const context = element.getContext(
        '2d',
        canvas.readsPixels ? { willReadFrequently: true } : undefined,
      );
      if (!context) throw new ToolError(s.noDrawingSurface);
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, element.width, element.height);
      await canvas.draw(context, values, {
        width,
        height,
        source: bitmap,
        signal,
      });
      if (oversized) throw new ToolError(s.outputTooLarge(width, height));
      if (!signal.aborted) {
        setFailure(null);
        setPainted((count) => count + 1);
      }
    } catch (error) {
      if (!signal.aborted && !isAbortError(error)) {
        releaseCanvas(element);
        setFailure({ error });
      }
    }
  });

  useEffect(() => {
    if (!canvas || waitingForSource) return;
    const controller = new AbortController();
    // One repaint per frame is plenty while a slider is being dragged.
    const frame = requestAnimationFrame(() => void paint(controller.signal));
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
    };
  }, [canvas, waitingForSource, values, bitmap, width, height]);

  useEffect(() => {
    if (!hasCanvas) return;
    const element = canvasRef.current;
    return () => releaseCanvas(element);
  }, [hasCanvas]);

  useEffect(() => {
    if (failure) releaseCanvas(canvasRef.current);
  }, [failure]);

  const loadAbort = useRef<AbortController | null>(null);

  useEffect(() => () => bitmap?.close(), [bitmap]);
  useEffect(
    () => () => {
      loadAbort.current?.abort();
      loadAbort.current = null;
    },
    [],
  );

  async function loadSource(file: File | undefined) {
    if (!file) return;
    // Decided from the size alone: a file over the tool's limit is never decoded.
    const tooLarge = checkFile(file);
    if (tooLarge) {
      setFailure({ error: tooLarge });
      return;
    }
    loadAbort.current?.abort();
    const controller = new AbortController();
    loadAbort.current = controller;
    try {
      const decode = source?.decode ?? (await import('@/lib/files')).decodeImage;
      const decoded = await decode(file, { signal: controller.signal });
      if (controller.signal.aborted) {
        decoded.close();
        return;
      }
      setBitmap(decoded);
      setSourceName(file.name);
      setWarning(warnFile(file));
      setFailure(null);
      // An image is in: a result is likely, so the bar that will hold it is fetched now.
      preloadResultBar();
    } catch (error) {
      if (!controller.signal.aborted && !isAbortError(error)) setFailure({ error });
    } finally {
      if (loadAbort.current === controller) loadAbort.current = null;
    }
  }

  function baseName(): string {
    const name =
      typeof canvas?.filename === 'function' ? canvas.filename(values) : canvas?.filename;
    return name ?? 'image';
  }

  /** The canvas as a file of one format. Throws where the browser cannot write that format. */
  async function encode(format: ImageFormat): Promise<Blob> {
    const element = canvasRef.current;
    if (!element) throw new ToolError(s.noDrawingSurface);
    const { canvasToBlob } = await import('@/lib/files');
    return canvasToBlob(element, MIME[format], format === 'png' ? undefined : 0.92);
  }

  /** The plain way out while the result bar's code is still on its way. */
  async function saveNow(format: ImageFormat) {
    try {
      downloadBlob(await encode(format), `${baseName()}.${EXTENSION[format]}`);
    } catch (error) {
      // A plain reason where there is one (fingerprinting protection altering the pixels).
      const reason = error instanceof ToolError ? error.message : null;
      toast(reason ?? s.saveFailed(FORMAT_NAME[format]), { tone: 'danger' });
    }
  }

  // Only what this browser really writes (Safari cannot write WebP). Until that is known, the
  // formats every browser writes.
  const formats = (canvas?.formats ?? ['png']).filter((format) =>
    writable ? writable.includes(MIME[format]) : format !== 'webp',
  );
  const mainFormat = formats[0] ?? 'png';
  const snippets = code ? code(values) : [];
  const extraExports = exports ? exports(values) : [];
  const alt =
    typeof canvas?.alt === 'function' ? canvas.alt(values) : (canvas?.alt ?? s.defaultAlt);
  const hasImage = Boolean(canvas) && !waitingForSource && !failure;
  // With no canvas, the first snippet is the result: the bar is its way out.
  const mainSnippet = canvas ? undefined : snippets[0];
  // Everything else that can be saved sits under the caret beside Save.
  const exportChoices: SaveAlternative[] = extraExports.map((item) => ({
    label: item.label,
    filename: item.filename,
    mime: item.mime,
    content: item.build,
    failed: s.exportFailed,
  }));
  const imageChoices: SaveAlternative[] = formats.slice(1).map((format) => ({
    label: s.saveAsFormat(FORMAT_NAME[format]),
    filename: `${baseName()}.${EXTENSION[format]}`,
    content: () => encode(format),
    failed: s.saveFailed(FORMAT_NAME[format]),
  }));

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:items-start">
      <div className="flex min-w-0 flex-col gap-4 max-lg:order-2">
        {source && canvas ? (
          bitmap ? (
            <div className="flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2.5">
              <ImageUp aria-hidden="true" className="size-4 shrink-0 text-ink-faint" />
              <div className="min-w-0 flex-1">
                <FileName name={sourceName} className="text-sm font-medium text-ink" />
                <p className="font-mono text-xs text-ink-faint tabular">
                  {s.pixels(bitmap.width, bitmap.height)}
                </p>
              </div>
              <IconButton
                label={s.removeImage}
                icon={<X aria-hidden="true" />}
                onClick={() => {
                  loadAbort.current?.abort();
                  loadAbort.current = null;
                  setBitmap(null);
                  setSourceName('');
                  setWarning(null);
                }}
              />
            </div>
          ) : (
            <Dropzone
              accept={source.accept ?? runtime?.files?.accept ?? ['image/*']}
              multiple={false}
              compact
              title={source.title ?? s.chooseImage}
              hint={source.hint}
              onFiles={([file]) => void loadSource(file)}
            />
          )
        ) : null}

        <Pane
          title={controlsTitle}
          actions={
            <IconButton
              label={s.reset}
              caption={s.resetWord}
              icon={<RotateCcw aria-hidden="true" />}
              disabled={pristine}
              onClick={reset}
            />
          }
        >
          <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
        </Pane>
      </div>

      <div className="flex min-w-0 flex-col gap-4 max-lg:order-1">
        <Pane
          title={previewTitle}
          flush
          footer={size ? <span>{s.pixels(width, height)}</span> : undefined}
        >
          {failure ? (
            <div className="p-3">
              <ErrorNotice error={failure.error} />
            </div>
          ) : null}
          {warning && bitmap ? (
            <div className="p-3">
              <Notice tone="warn" role="status" title={limitStrings.warningTitle}>
                {warning}
              </Notice>
            </div>
          ) : null}
          {waitingForSource ? (
            <EmptyState icon={<ImageUp aria-hidden="true" />} title={s.emptyTitle}>
              {s.emptyHint}
            </EmptyState>
          ) : canvas ? (
            <div className="checker flex max-h-[34rem] min-h-48 items-center justify-center overflow-auto p-4">
              <canvas
                ref={canvasRef}
                width={surfaceWidth}
                height={surfaceHeight}
                role="img"
                aria-label={alt}
                className="h-auto max-h-[30rem] w-auto max-w-full rounded-xs shadow-lift"
              />
            </div>
          ) : preview ? (
            <div className="checker flex min-h-48 items-center justify-center p-4">
              {preview(values)}
            </div>
          ) : null}
        </Pane>

        {hasImage ? (
          <LazyResultBar
            status="done"
            label={s.resultBar}
            headline={headline ? headline(values) : s.imageReady}
            image={{
              filename: `${baseName()}.${EXTENSION[mainFormat]}`,
              blob: () => encode(mainFormat),
              version: painted,
            }}
            alternatives={[...imageChoices, ...exportChoices]}
            next={runtime?.next}
            // The first picture is there on arrival: it has this until the
            // bar's code is fetched.
            fallback={
              <StandingResult
                headline={headline ? headline(values) : s.imageReady}
                name={`${baseName()}.${EXTENSION[mainFormat]}`}
              >
                <Button
                  variant="primary"
                  size="lg"
                  icon={<Download aria-hidden="true" />}
                  aria-label={s.saveNamed(`${baseName()}.${EXTENSION[mainFormat]}`)}
                  onClick={() => saveNow(mainFormat)}
                >
                  {s.save}
                </Button>
              </StandingResult>
            }
          />
        ) : mainSnippet ? (
          <LazyResultBar
            status="done"
            label={s.resultBar}
            headline={headline ? headline(values) : s.codeReady(mainSnippet.label)}
            text={{
              value: mainSnippet.text,
              filename: mainSnippet.filename ?? 'snippet.txt',
              copyLabel: s.copyNamed(mainSnippet.label),
            }}
            alternatives={exportChoices}
            next={runtime?.next}
            fallback={
              <StandingResult
                headline={headline ? headline(values) : s.codeReady(mainSnippet.label)}
                name={mainSnippet.filename ?? 'snippet.txt'}
              >
                <DownloadButton
                  filename={mainSnippet.filename ?? 'snippet.txt'}
                  content={mainSnippet.text}
                  label={s.save}
                  what={s.saveNamed(mainSnippet.filename ?? 'snippet.txt')}
                  variant="primary"
                  size="lg"
                />
                <CopyButton
                  text={mainSnippet.text}
                  label={s.copy}
                  what={s.copyNamed(mainSnippet.label)}
                  size="lg"
                />
              </StandingResult>
            }
          />
        ) : !canvas && extraExports.length > 0 ? (
          // Nothing to preview as a file and no code: the exports are the result.
          <div className="flex flex-wrap items-center gap-2">
            {extraExports.map((item) => (
              <DownloadButton
                key={item.label}
                filename={item.filename}
                content={item.build}
                type={item.mime}
                label={item.label}
                size="md"
              />
            ))}
          </div>
        ) : null}

        {footer ? footer(values) : null}

        {snippets.map((snippet) => (
          <Pane
            key={snippet.label}
            title={snippet.label}
            flush
            actions={
              <>
                <CopyButton
                  text={snippet.text}
                  label={s.copy}
                  what={s.copyNamed(snippet.label)}
                  variant="ghost"
                />
                {snippet.filename ? (
                  <DownloadButton
                    filename={snippet.filename}
                    content={snippet.text}
                    label={s.save}
                    what={s.saveNamed(snippet.filename)}
                    variant="ghost"
                  />
                ) : null}
              </>
            }
          >
            <pre
              tabIndex={0}
              className="max-h-64 scrollbar-slim overflow-auto p-3 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap text-ink"
            >
              {snippet.text}
            </pre>
          </Pane>
        ))}
      </div>
    </ToolLayout>
  );
}
