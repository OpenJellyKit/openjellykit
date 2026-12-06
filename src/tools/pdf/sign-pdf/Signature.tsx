'use client';

import { Eraser, ImageUp, Redo2, Undo2 } from 'lucide-react';
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from 'react';
import {
  addStroke,
  canRedo,
  canUndo,
  clearDrawing,
  emptyHistory,
  inkBounds,
  redo,
  shapePath,
  strokeShape,
  undo,
  type InkPoint,
  type StrokeStyle,
} from '@/engines/ink-strokes';
import { cx } from '@/lib/cx';
import { isAbortError, ToolError } from '@/lib/errors';
import { bytesToBlob } from '@/lib/files';
import {
  Button,
  ErrorNotice,
  IconButton,
  ProgressBar,
  Segmented,
  Slider,
  TextInput,
  Toggle,
  useObjectUrl,
} from '@/ui';
import { strokesPicture, textPicture, uploadedPicture, type Picture } from './draw';
import {
  cleanName,
  INKS,
  MOST_NAME_CHARACTERS,
  MOST_POINTS,
  PAD,
  PAD_MARGIN,
  padPoint,
  penStyle,
  TYPED_STYLES,
  typedFont,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

/** What the signing desk asks of this panel: the signature as it stands, as a picture. */
export type SignatureHandle = {
  /** Throws a ToolError saying what is missing when there is no signature yet. */
  make(): Promise<Picture>;
};

/** Sharper than this buys nothing on screen and costs memory on phones. */
const MOST_DEVICE_PIXELS = 3;
const MOST_PAD_PIXELS = 2400;

type LiveStroke = { id: number; rect: DOMRect; points: InkPoint[] };
type Scene = { paths: Path2D[]; color: string; style: StrokeStyle };

const STYLE_IDS = Object.keys(TYPED_STYLES) as Options['style'][];

const optionsOf = <K extends 'mode' | 'ink'>(key: K) =>
  fields[key].options as readonly { value: Options[K]; label: string }[];

function paintScene(canvas: HTMLCanvasElement | null, scene: Scene, stroke: LiveStroke | null) {
  const context = canvas?.getContext('2d');
  if (!canvas || !context) return;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  const scale = canvas.width / PAD.width;
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.fillStyle = scene.color;
  for (const path of scene.paths) context.fill(path);
  if (stroke && stroke.points.length > 0) {
    context.fill(new Path2D(shapePath(strokeShape(stroke.points, scene.style))));
  }
}

function fitCanvas(canvas: HTMLCanvasElement): void {
  const ratio = Math.min(MOST_DEVICE_PIXELS, window.devicePixelRatio || 1);
  const width = Math.min(MOST_PAD_PIXELS, Math.max(1, Math.round(canvas.clientWidth * ratio)));
  const height = Math.max(1, Math.round((width * PAD.height) / PAD.width));
  if (canvas.width === width && canvas.height === height) return;
  canvas.width = width;
  canvas.height = height;
}

/**
 * Where a signature is made: drawn on a pad, typed in a handwriting-like font
 * of the device, or lifted from an uploaded picture. It holds the strokes, the
 * name and the picture; the desk asks it for the finished picture when one is
 * to be placed.
 */
export function SignaturePanel({
  values,
  set,
  disabled,
  ref,
}: {
  values: Options;
  set: <K extends keyof Options>(key: K, value: Options[K]) => void;
  disabled?: boolean;
  ref: Ref<SignatureHandle>;
}) {
  const [history, setHistory] = useState(emptyHistory);
  const [name, setName] = useState('');
  const [source, setSource] = useState<File | null>(null);
  const [uploaded, setUploaded] = useState<{ picture: Picture; blob: Blob } | null>(null);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const live = useRef<LiveStroke | null>(null);
  const frame = useRef(0);
  /** The last picture made and what it was made from, so placing twice stores one picture. */
  const made = useRef<{ from: readonly unknown[]; picture: Picture } | null>(null);
  const previewUrl = useObjectUrl(uploaded?.blob);

  const color = INKS[values.ink];
  const style = useMemo(() => penStyle(values.thickness), [values.thickness]);
  const shapes = useMemo(
    () => history.present.map((stroke) => strokeShape(stroke, style)),
    [history.present, style],
  );
  const paths = useMemo(() => shapes.map((shape) => new Path2D(shapePath(shape))), [shapes]);
  const strokes = history.present.length;
  const scene = useRef<Scene>({ paths, color, style });

  function schedulePaint() {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      paintScene(canvasRef.current, scene.current, live.current);
    });
  }

  useEffect(() => {
    scene.current = { paths, color, style };
    paintScene(canvasRef.current, scene.current, live.current);
  }, [paths, color, style, values.mode]);

  // The pad is sized to the pixels it covers, and redrawn, whenever its size changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const fit = () => {
      fitCanvas(canvas);
      paintScene(canvas, scene.current, live.current);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [values.mode]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // The uploaded file is read again when the background choice changes.
  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    uploadedPicture(source, values.removeBackground, controller.signal)
      .then((picture) => {
        if (controller.signal.aborted) return;
        setUploaded({ picture, blob: bytesToBlob(picture.png, 'image/png') });
        setProblem(null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setUploaded(null);
        setProblem(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setReading(false);
      });
    return () => controller.abort();
  }, [source, values.removeBackground]);

  useImperativeHandle(ref, () => ({
    async make() {
      const from: readonly unknown[] =
        values.mode === 'draw'
          ? ['draw', history.present, values.thickness, values.ink]
          : values.mode === 'type'
            ? ['type', name, values.style, values.ink]
            : ['upload', uploaded?.picture];
      const last = made.current;
      if (last && last.from.length === from.length && last.from.every((v, i) => v === from[i])) {
        return last.picture;
      }
      let picture: Picture;
      if (values.mode === 'draw') {
        const box = inkBounds(shapes, PAD_MARGIN);
        if (!box) throw new ToolError(s.noSignatureDrawn);
        picture = await strokesPicture(
          shapes.map((shape) => shapePath(shape)).filter(Boolean),
          box,
          color,
        );
      } else if (values.mode === 'type') {
        const text = cleanName(name);
        picture = await textPicture(text, (pixels) => typedFont(values.style, pixels), color);
      } else {
        if (!uploaded) throw new ToolError(s.noImageChosen);
        picture = uploaded.picture;
      }
      made.current = { from, picture };
      return picture;
    },
  }));

  function take(stroke: LiveStroke, event: PointerEvent) {
    if (stroke.points.length >= MOST_POINTS) return;
    const point = padPoint(
      event.clientX,
      event.clientY,
      stroke.rect,
      event.timeStamp,
      event.pressure,
    );
    if (point) stroke.points.push(point);
  }

  function start(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (live.current || disabled) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget;
    try {
      target.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser does not track cannot be captured; drawing still works.
    }
    const stroke = { id: event.pointerId, rect: target.getBoundingClientRect(), points: [] };
    live.current = stroke;
    take(stroke, event.nativeEvent);
    setProblem(null);
    schedulePaint();
  }

  function move(event: ReactPointerEvent<HTMLCanvasElement>) {
    const stroke = live.current;
    if (!stroke || event.pointerId !== stroke.id) return;
    const native = event.nativeEvent;
    const coalesced =
      typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    for (const each of coalesced.length > 0 ? coalesced : [native]) take(stroke, each);
    schedulePaint();
  }

  function finish(event: ReactPointerEvent<HTMLCanvasElement>) {
    const stroke = live.current;
    if (!stroke || event.pointerId !== stroke.id) return;
    if (event.type === 'pointerup' && stroke.points.length < MOST_POINTS) {
      // A lifted pen reports no pressure; the last point's is kept, so a mouse stays constant.
      const point = padPoint(
        event.clientX,
        event.clientY,
        stroke.rect,
        event.timeStamp,
        stroke.points[stroke.points.length - 1]?.pressure,
      );
      if (point) stroke.points.push(point);
    }
    live.current = null;
    if (stroke.points.length > 0) setHistory((before) => addStroke(before, stroke.points));
    schedulePaint();
  }

  function choose(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setProblem(null);
    setReading(true);
    setSource(file);
  }

  const sample = name.trim() === '' ? s.styleSample : name.trim();

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Segmented
        label={s.mode}
        value={values.mode}
        onChange={(mode) => {
          setProblem(null);
          set('mode', mode);
        }}
        options={optionsOf('mode')}
      />

      {values.mode === 'draw' ? (
        <div className="flex min-w-0 flex-col gap-2">
          <div className="relative w-full overflow-hidden rounded-md border border-line-strong inset-shadow-well">
            {/* Paper, not a theme colour: the ink is shown as it will look on a page. */}
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={s.padLabel(strokes)}
              data-signature-pad=""
              className="block aspect-[5/2] w-full cursor-crosshair touch-none select-none"
              style={{ background: '#fdfdfb', WebkitTouchCallout: 'none' }}
              onPointerDown={start}
              onPointerMove={move}
              onPointerUp={finish}
              onPointerCancel={finish}
              onLostPointerCapture={finish}
              onContextMenu={(event) => event.preventDefault()}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-[6%] bottom-[22%] border-b border-dashed"
              style={{ borderColor: '#9a9a94' }}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 text-xs text-ink-soft">
              <span role="status">{strokes > 0 ? s.strokes(strokes) : s.padHint}</span>
            </p>
            <div className="flex shrink-0 items-center gap-0.5">
              <IconButton
                label={s.undo}
                icon={<Undo2 aria-hidden="true" />}
                disabled={!canUndo(history)}
                onClick={() => setHistory(undo)}
              />
              <IconButton
                label={s.redo}
                icon={<Redo2 aria-hidden="true" />}
                disabled={!canRedo(history)}
                onClick={() => setHistory(redo)}
              />
              <IconButton
                label={s.clear}
                icon={<Eraser aria-hidden="true" />}
                disabled={strokes === 0}
                onClick={() => setHistory(clearDrawing)}
              />
            </div>
          </div>
        </div>
      ) : null}

      {values.mode === 'type' ? (
        <div className="flex min-w-0 flex-col gap-3">
          <TextInput
            label={s.nameLabel}
            value={name}
            onChange={(next) => {
              setProblem(null);
              setName(next);
            }}
            placeholder={s.namePlaceholder}
            maxLength={MOST_NAME_CHARACTERS}
            autoComplete="off"
            spellCheck={false}
          />
          <div role="group" aria-label={s.stylePicker} className="grid grid-cols-2 gap-2">
            {STYLE_IDS.map((id) => {
              const look = TYPED_STYLES[id];
              const chosen = values.style === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={chosen}
                  onClick={() => set('style', id)}
                  className={cx(
                    'flex min-h-16 min-w-0 press flex-col items-stretch justify-between gap-1 rounded-md border px-2.5 py-2 text-left shadow-lift shade',
                    chosen ? 'border-accent-line bg-accent-soft' : 'border-field bg-surface',
                  )}
                >
                  {/* Shown on paper, like the pad: the look is the point, not the theme. */}
                  <span
                    aria-hidden="true"
                    className="block truncate rounded-sm px-1.5 py-1 text-xl leading-tight"
                    style={{
                      fontFamily: look.family,
                      fontStyle: look.italic ? 'italic' : 'normal',
                      fontWeight: look.weight,
                      color,
                      background: '#fdfdfb',
                    }}
                  >
                    {sample}
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-medium text-ink">
                    <span
                      aria-hidden="true"
                      className={cx(
                        'size-2.5 shrink-0 rounded-full border',
                        chosen ? 'border-accent bg-accent' : 'border-field',
                      )}
                    />
                    {fields.style.options.find((option) => option.value === id)?.label}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-ink-soft">{s.styleNote}</p>
        </div>
      ) : null}

      {values.mode === 'upload' ? (
        <div className="flex min-w-0 flex-col gap-3">
          <input
            ref={fileInput}
            type="file"
            hidden
            data-signature-image=""
            accept="image/png,image/jpeg,image/webp,image/heic,image/heif,.heic,.heif"
            onChange={(event) => {
              choose(event.target.files);
              // The same file can be chosen again after a change of mind.
              event.target.value = '';
            }}
          />
          {uploaded && previewUrl ? (
            <div className="checker overflow-hidden rounded-md border border-line-strong p-3">
              <img
                src={previewUrl}
                alt={s.imagePreview}
                className="mx-auto block max-h-32 max-w-full"
              />
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              icon={<ImageUp aria-hidden="true" />}
              disabled={disabled || reading}
              onClick={() => fileInput.current?.click()}
            >
              {uploaded ? s.replaceImage : s.chooseImage}
            </Button>
          </div>
          <p className="text-xs text-ink-soft">{s.imageHint}</p>
          {reading ? <ProgressBar value={null} label={s.readingImage} /> : null}
          <Toggle
            label={s.removeBackground}
            hint={s.removeBackgroundHelp}
            checked={values.removeBackground}
            onChange={(next) => set('removeBackground', next)}
          />
        </div>
      ) : null}

      {values.mode !== 'upload' ? (
        <Segmented
          label={s.ink}
          value={values.ink}
          onChange={(ink) => set('ink', ink)}
          options={optionsOf('ink')}
        />
      ) : null}
      {values.mode === 'draw' ? (
        <Slider
          label={s.thickness}
          value={values.thickness}
          onChange={(thickness) => set('thickness', thickness)}
          min={1}
          max={8}
          step={1}
        />
      ) : null}
      {problem ? <ErrorNotice error={problem} /> : null}
    </div>
  );
}
