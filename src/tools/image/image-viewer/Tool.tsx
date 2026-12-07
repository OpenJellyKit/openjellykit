'use client';

import {
  ChevronLeft,
  ChevronRight,
  FlipHorizontal2,
  FlipVertical2,
  FolderOpen,
  RotateCcw,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  decodeImage,
  fitScale as canvasFitScale,
  FORMAT_LABEL,
  maxCanvasPixels,
  planRender,
  type DecodedImage,
} from '@/engines/image-canvas';
import { isAbortError } from '@/lib/errors';
import { matchesAccept, releaseCanvas } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import {
  Button,
  Dropzone,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Kbd,
  Notice,
  Pane,
  Spinner,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import {
  effectiveScale,
  keyAction,
  naturalOrder,
  rotate,
  stepZoom,
  turnedSize,
  wrapIndex,
  zoomPercent,
  type Rotation,
  type Size,
  type ViewAction,
  type Zoom,
} from './logic';
import { fields } from './options';
import { s } from './strings';

type View = { zoom: Zoom; rotation: Rotation; flipH: boolean; flipV: boolean };
const START_VIEW: View = { zoom: 'fit', rotation: 0, flipH: false, flipV: false };
/** Share of the visible area one Shift+arrow press moves a zoomed picture. */
const PAN_SHARE = 0.2;
/** Space kept around the picture inside the viewer. */
const VIEW_PADDING = 16;

const BACKDROP = { dark: '#161616', light: '#ffffff' } as const;

function canPickFolders(): boolean {
  return typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input');
}

export default function ImageViewer() {
  const runtime = useToolRuntime();
  const accept = runtime?.files?.accept ?? ['image/*'];
  const { admit } = useInputLimits();
  const { values, set } = useFieldValues(fields);
  const [files, setFiles] = useState<File[]>([]);
  const [index, setIndex] = useState(0);
  const [refused, setRefused] = useState<string[]>([]);
  const [view, setView] = useState<View>(START_VIEW);
  const [opened, setOpened] = useState<{
    file: File;
    image: DecodedImage | null;
    error: unknown;
  } | null>(null);
  const [box, setBox] = useState<Size>({ width: 0, height: 0 });
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const folderInput = useRef<HTMLInputElement | null>(null);
  const drag = useRef<{ x: number; y: number; id: number } | null>(null);
  // Tools render only in the browser, after hydration, so this can be read during render.
  const folders = canPickFolders();

  const file = files[index];
  const hasFiles = files.length > 0;
  const current = opened && opened.file === file ? opened : null;
  const image = current?.image ?? null;
  const failure = current?.error ?? null;
  const loading = Boolean(file) && !current;

  // Opens the current file; only one decoded picture is held at a time.
  useEffect(() => {
    if (!file) return;
    const controller = new AbortController();
    let held: DecodedImage | null = null;
    // Only shown, never saved: a phone's reduced decode of a very large photo is fine to look at.
    decodeImage(file, { signal: controller.signal, allowReduced: true })
      .then((decoded) => {
        if (controller.signal.aborted) {
          decoded.close();
          return;
        }
        held = decoded;
        setOpened({ file, image: decoded, error: null });
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) setOpened({ file, image: null, error });
      });
    return () => {
      controller.abort();
      held?.close();
      setOpened(null);
    };
  }, [file]);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setBox({
        width: Math.max(0, element.clientWidth - 2 * VIEW_PADDING),
        height: Math.max(0, element.clientHeight - 2 * VIEW_PADDING),
      }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasFiles]);

  // Draws the picture turned and mirrored directly onto the display canvas, avoiding an extra
  // full-resolution offscreen copy; zoom is only its displayed CSS size.
  useEffect(() => {
    const element = canvas.current;
    if (!element || !image) return;
    const turned = turnedSize(image.bitmap, view.rotation);
    const clamp = canvasFitScale(turned, maxCanvasPixels());
    const plan = planRender(image.bitmap, {
      rotate: view.rotation,
      flipH: view.flipH,
      flipV: view.flipV,
      width: Math.max(1, Math.round(turned.width * clamp)),
      height: Math.max(1, Math.round(turned.height * clamp)),
    });
    element.width = plan.width;
    element.height = plan.height;
    const context = element.getContext('2d');
    if (context) {
      context.save();
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.setTransform(...plan.matrix);
      context.drawImage(image.bitmap, 0, 0);
      context.restore();
    }
    return () => releaseCanvas(element);
  }, [image, view.rotation, view.flipH, view.flipV]);

  function open(incoming: File[]) {
    const images = incoming.filter((candidate) => matchesAccept(candidate, accept));
    const intake = admit(naturalOrder(images));
    setRefused(incoming.length > 0 && images.length === 0 ? [s.noImagesInFolder] : intake.refused);
    if (intake.accepted.length === 0) return;
    setFiles(intake.accepted);
    setIndex(0);
    setView(START_VIEW);
    requestAnimationFrame(() => viewport.current?.focus());
  }

  function close() {
    setFiles([]);
    setRefused([]);
    setIndex(0);
  }

  const size = image ? turnedSize(image, view.rotation) : null;
  const scale = size ? effectiveScale(view.zoom, size, box) : 1;

  function go(to: number) {
    setIndex(to);
    setView((current) => ({ ...START_VIEW, zoom: current.zoom === 'fit' ? 'fit' : current.zoom }));
  }

  function apply(action: ViewAction) {
    const count = files.length;
    switch (action.type) {
      case 'previous':
        return go(wrapIndex(index, -1, count));
      case 'next':
        return go(wrapIndex(index, 1, count));
      case 'first':
        return go(0);
      case 'last':
        return go(Math.max(0, count - 1));
      case 'zoom-in':
        return setView((current) => ({ ...current, zoom: stepZoom(scale, 1) }));
      case 'zoom-out':
        return setView((current) => ({ ...current, zoom: stepZoom(scale, -1) }));
      case 'fit':
        return setView((current) => ({ ...current, zoom: 'fit' }));
      case 'actual':
        return setView((current) => ({ ...current, zoom: 1 }));
      case 'rotate':
        return setView((current) => ({
          ...current,
          rotation: rotate(current.rotation, action.by),
        }));
      case 'flip':
        return setView((current) =>
          action.axis === 'h'
            ? { ...current, flipH: !current.flipH }
            : { ...current, flipV: !current.flipV },
        );
      case 'pan': {
        const element = viewport.current;
        element?.scrollBy({
          left: action.dx * element.clientWidth * PAN_SHARE,
          top: action.dy * element.clientHeight * PAN_SHARE,
        });
      }
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const action = keyAction(event.key, {
      shift: event.shiftKey,
      ctrlOrMeta: event.ctrlKey || event.metaKey || event.altKey,
    });
    if (!action) return;
    event.preventDefault();
    apply(action);
  }

  // Touch already scrolls the viewer; a mouse or pen drags it.
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch' || event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    event.currentTarget.scrollBy(start.x - event.clientX, start.y - event.clientY);
    drag.current = { ...start, x: event.clientX, y: event.clientY };
  }
  function onPointerUp() {
    drag.current = null;
  }

  const backdrop = values.backdrop === 'checker' ? undefined : BACKDROP[values.backdrop];

  return (
    <ToolLayout>
      {refused.length > 0 ? (
        <Notice tone="warn" role="status">
          {refused.join(' ')}
        </Notice>
      ) : null}
      {files.length === 0 || !file ? (
        <div className="flex flex-col gap-3">
          <Dropzone accept={accept} multiple title={s.dropTitle} hint={s.dropHint} onFiles={open} />
          {folders ? (
            <div>
              <Button
                icon={<FolderOpen aria-hidden="true" />}
                onClick={() => folderInput.current?.click()}
              >
                {s.openFolder}
              </Button>
              <input
                ref={(element) => {
                  folderInput.current = element;
                  if (element) element.webkitdirectory = true;
                }}
                type="file"
                multiple
                hidden
                onChange={(event) => {
                  open([...(event.target.files ?? [])]);
                  event.target.value = '';
                }}
              />
            </div>
          ) : null}
        </div>
      ) : (
        <Pane
          title={file.name}
          flush
          actions={<IconButton label={s.close} icon={<X aria-hidden="true" />} onClick={close} />}
          footer={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="tabular">{s.position(index + 1, files.length)}</span>
              {image ? (
                <span className="tabular">
                  {s.details(
                    (image.reducedFrom ?? image).width,
                    (image.reducedFrom ?? image).height,
                    image.format ? FORMAT_LABEL[image.format] : s.unknownFormat,
                    formatBytes(file.size),
                  )}
                </span>
              ) : null}
            </span>
          }
        >
          <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1.5">
            <IconButton
              label={s.previous}
              icon={<ChevronLeft aria-hidden="true" />}
              disabled={files.length < 2}
              onClick={() => apply({ type: 'previous' })}
            />
            <IconButton
              label={s.next}
              icon={<ChevronRight aria-hidden="true" />}
              disabled={files.length < 2}
              onClick={() => apply({ type: 'next' })}
            />
            <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
            <IconButton
              label={s.zoomOut}
              icon={<ZoomOut aria-hidden="true" />}
              onClick={() => apply({ type: 'zoom-out' })}
            />
            <span className="min-w-12 text-center font-mono text-xs text-ink-soft tabular">
              {s.zoom(zoomPercent(scale))}
            </span>
            <IconButton
              label={s.zoomIn}
              icon={<ZoomIn aria-hidden="true" />}
              onClick={() => apply({ type: 'zoom-in' })}
            />
            <Button
              size="sm"
              variant="ghost"
              aria-label={s.fitLabel}
              aria-pressed={view.zoom === 'fit'}
              onClick={() => apply({ type: 'fit' })}
            >
              {s.fit}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label={s.actualLabel}
              aria-pressed={view.zoom === 1}
              onClick={() => apply({ type: 'actual' })}
            >
              {s.actual}
            </Button>
            <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
            <IconButton
              label={s.rotateLeft}
              icon={<RotateCcw aria-hidden="true" />}
              onClick={() => apply({ type: 'rotate', by: -90 })}
            />
            <IconButton
              label={s.rotateRight}
              icon={<RotateCw aria-hidden="true" />}
              onClick={() => apply({ type: 'rotate', by: 90 })}
            />
            <IconButton
              label={s.flipH}
              icon={<FlipHorizontal2 aria-hidden="true" />}
              onClick={() => apply({ type: 'flip', axis: 'h' })}
            />
            <IconButton
              label={s.flipV}
              icon={<FlipVertical2 aria-hidden="true" />}
              onClick={() => apply({ type: 'flip', axis: 'v' })}
            />
          </div>
          <div
            ref={viewport}
            tabIndex={0}
            role="group"
            aria-label={s.viewer}
            aria-describedby="image-viewer-help"
            onKeyDown={onKeyDown}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className={`relative flex h-[min(70vh,44rem)] min-h-64 scrollbar-slim overflow-auto p-4 select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${backdrop ? '' : 'checker'}`}
            style={backdrop ? { background: backdrop } : undefined}
          >
            {failure ? (
              <div className="m-auto max-w-md">
                <ErrorNotice error={failure} />
              </div>
            ) : image && size ? (
              <canvas
                ref={canvas}
                role="img"
                aria-label={s.alt(file.name)}
                className="m-auto flex-none"
                style={{
                  width: `${Math.max(1, size.width * scale)}px`,
                  height: `${Math.max(1, size.height * scale)}px`,
                  imageRendering: values.pixelated && scale > 1 ? 'pixelated' : 'auto',
                }}
              />
            ) : (
              <div className="m-auto flex items-center gap-2 text-sm text-ink-soft">
                {loading ? <Spinner /> : null}
                {s.loading}
              </div>
            )}
          </div>
          {image?.animated ? (
            <div className="border-t border-line p-2">
              <Notice tone="info">{s.animatedNote}</Notice>
            </div>
          ) : null}
          <p className="sr-only" aria-live="polite">
            {s.announce(index + 1, files.length, file.name)}
          </p>
          <p id="image-viewer-help" className="sr-only">
            {s.viewerHelp}
          </p>
        </Pane>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Pane title={s.backdrop}>
          <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
        </Pane>
        <Pane title={s.shortcuts}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
            <dt>
              <Kbd>{s.kLeft}</Kbd> <Kbd>{s.kRight}</Kbd>
            </dt>
            <dd className="text-ink-soft">{s.keyNavigate}</dd>
            <dt>
              <Kbd>{s.kHome}</Kbd> <Kbd>{s.kEnd}</Kbd>
            </dt>
            <dd className="text-ink-soft">{s.keyEnds}</dd>
            <dt>
              <Kbd>{s.kPlus}</Kbd> <Kbd>{s.kMinus}</Kbd>
            </dt>
            <dd className="text-ink-soft">{s.keyZoom}</dd>
            <dt>
              <Kbd>{s.kZero}</Kbd> <Kbd>{s.kOne}</Kbd>
            </dt>
            <dd className="text-ink-soft">{s.keyFit}</dd>
            <dt>
              <Kbd>{s.kR}</Kbd>
            </dt>
            <dd className="text-ink-soft">{s.keyRotate}</dd>
            <dt>
              <Kbd>{s.kH}</Kbd> <Kbd>{s.kV}</Kbd>
            </dt>
            <dd className="text-ink-soft">{s.keyFlip}</dd>
            <dt>
              <Kbd>{s.keyShift}</Kbd> <Kbd>{s.kArrows}</Kbd>
            </dt>
            <dd className="text-ink-soft">{s.keyPan}</dd>
          </dl>
        </Pane>
      </div>
    </ToolLayout>
  );
}
