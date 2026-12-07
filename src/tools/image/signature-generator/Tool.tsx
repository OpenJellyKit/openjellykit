'use client';

import { Download, Eraser, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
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
import { downloadBlob, downloadText } from '@/lib/download';
import { canvasToBlob, context2d, createCanvas, releaseCanvas } from '@/lib/files';
import {
  Button,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import {
  drawingShapes,
  exportPlan,
  exportSize,
  inkColor,
  liftPoint,
  MARGIN,
  MOST_PIXELS_ACROSS,
  MOST_POINTS,
  penStyle,
  signatureSvg,
  SURFACE,
  surfacePoint,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/** Sharper than this buys nothing on screen and costs memory on phones. */
const MOST_DEVICE_PIXELS = 3;

type LiveStroke = { id: number; rect: DOMRect; points: InkPoint[] };
type Scene = { paths: Path2D[]; color: string; style: StrokeStyle };

/** Draws the finished strokes and the one being drawn, at the canvas's own resolution. */
function paintScene(canvas: HTMLCanvasElement | null, scene: Scene, stroke: LiveStroke | null) {
  const context = canvas?.getContext('2d');
  if (!canvas || !context) return;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  const scale = canvas.width / SURFACE.width;
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.fillStyle = scene.color;
  for (const path of scene.paths) context.fill(path);
  if (stroke && stroke.points.length > 0) {
    context.fill(new Path2D(shapePath(strokeShape(stroke.points, scene.style))));
  }
}

/** Sizes the canvas to the device pixels it covers; true when that changed its size. */
function fitCanvas(canvas: HTMLCanvasElement): boolean {
  const ratio = Math.min(MOST_DEVICE_PIXELS, window.devicePixelRatio || 1);
  const width = Math.min(MOST_PIXELS_ACROSS, Math.max(1, Math.round(canvas.clientWidth * ratio)));
  const height = Math.max(1, Math.round((width * SURFACE.height) / SURFACE.width));
  if (canvas.width === width && canvas.height === height) return false;
  canvas.width = width;
  canvas.height = height;
  return true;
}

export default function SignatureGenerator() {
  const { values, set, reset, pristine } = useFieldValues(fields, { persist: 'hash' });
  const [history, setHistory] = useState(emptyHistory);
  const [failure, setFailure] = useState<unknown>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef<LiveStroke | null>(null);
  const frame = useRef(0);

  const { thickness, vary } = values;
  const style = useMemo(() => penStyle({ thickness, vary }), [thickness, vary]);
  const color = inkColor(values);
  const shapes = useMemo(() => drawingShapes(history.present, style), [history.present, style]);
  const paths = useMemo(() => shapes.map((shape) => new Path2D(shapePath(shape))), [shapes]);
  const count = history.present.length;
  const box = useMemo(() => inkBounds(shapes, MARGIN), [shapes]);
  const size = box ? exportSize(box, Number(values.pngHeight)) : null;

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
  }, [paths, color, style]);

  // Size the canvas to the pixels it covers, and redraw, whenever the surface
  // changes size: a resized window or a turned phone keeps the drawing.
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
      releaseCanvas(canvas);
    };
  }, []);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function take(stroke: LiveStroke, event: PointerEvent) {
    if (stroke.points.length >= MOST_POINTS) return;
    const point = surfacePoint(
      event.clientX,
      event.clientY,
      stroke.rect,
      event.timeStamp,
      event.pressure,
    );
    if (point) stroke.points.push(point);
  }

  function start(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (live.current) return;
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
    setFailure(null);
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
      const { clientX, clientY, timeStamp } = event.nativeEvent;
      const point = liftPoint(clientX, clientY, stroke.rect, timeStamp, stroke.points);
      if (point) stroke.points.push(point);
    }
    live.current = null;
    if (stroke.points.length > 0) setHistory((before) => addStroke(before, stroke.points));
    schedulePaint();
  }

  async function savePng() {
    setFailure(null);
    try {
      const plan = exportPlan(history.present, values);
      const canvas = createCanvas(plan.width, plan.height);
      let blob: Blob;
      try {
        const context = context2d(canvas);
        context.setTransform(
          plan.scale,
          0,
          0,
          plan.scale,
          -plan.box.x * plan.scale,
          -plan.box.y * plan.scale,
        );
        context.fillStyle = plan.color;
        for (const d of plan.paths) context.fill(new Path2D(d));
        blob = await canvasToBlob(canvas, 'image/png');
      } finally {
        releaseCanvas(canvas);
      }
      downloadBlob(blob, 'signature.png');
    } catch (error) {
      setFailure(error);
    }
  }

  function saveSvg() {
    setFailure(null);
    try {
      downloadText(
        signatureSvg(exportPlan(history.present, values)),
        'signature.svg',
        'image/svg+xml',
      );
    } catch (error) {
      setFailure(error);
    }
  }

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] lg:items-start">
      <div className="flex min-w-0 flex-col gap-4 max-lg:order-2">
        <Pane
          title={s.penTitle}
          actions={
            <IconButton
              label={s.reset}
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
          title={s.surfaceTitle}
          flush
          actions={
            <>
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
                disabled={count === 0}
                onClick={() => setHistory(clearDrawing)}
              />
            </>
          }
          footer={<span role="status">{s.strokes(count)}</span>}
        >
          <div className="p-3">
            <div className="relative w-full overflow-hidden rounded-md border border-line-strong">
              {/* Paper, not a theme color: the ink is previewed as it will look on a page. */}
              <canvas
                ref={canvasRef}
                role="img"
                aria-label={s.surfaceLabel(count)}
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
          </div>
        </Pane>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="lg"
            icon={<Download aria-hidden="true" />}
            disabled={count === 0}
            onClick={() => void savePng()}
          >
            {s.downloadPng}
          </Button>
          <Button icon={<Download aria-hidden="true" />} disabled={count === 0} onClick={saveSvg}>
            {s.downloadSvg}
          </Button>
        </div>
        {size ? (
          <p className="text-sm text-ink-soft">
            {size.narrowed
              ? s.pngNarrowed(size.width, size.height, MOST_PIXELS_ACROSS)
              : s.pngWillBe(size.width, size.height)}
          </p>
        ) : null}
        {failure ? <ErrorNotice error={failure} /> : null}
        <Notice tone="info">
          <p>{s.howToDraw}</p>
          <p className="mt-1">{s.notKept}</p>
        </Notice>
      </div>
    </ToolLayout>
  );
}
