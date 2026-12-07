'use client';

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { releaseCanvas, renderToCanvas, type Size } from '@/engines/image-canvas';
import { cx } from '@/lib/cx';
import { ToolError } from '@/lib/errors';
import { clamp } from '@/lib/format';
import {
  describeRect,
  drawRect,
  handlePoint,
  HANDLES,
  moveRect,
  orientedSize,
  previewSize,
  rectPercent,
  resizeRect,
  setRectField,
  stageSize,
  toImagePoint,
  toScreenLength,
  type Handle,
  type Orientation,
  type Point,
  type Rect,
} from './logic';
import { s } from './strings';

/** The longest side the preview is drawn at. The saved file is cut from the picture itself. */
const PREVIEW_SIDE = 2048;
/** How far a pointer travels on the dimmed area before it is drawing a new selection. */
const TAP_SLOP = 4;
/** Room kept around the picture, so handles on its very edge can still be taken hold of. */
const WELL_PADDING = 20;
/** Below this the handles' 44 px targets would cover the whole box: they move outside it. */
const TIGHT = 88;
/** A side shows its middle handle once that fits between the two corners' targets. */
const ROOMY = 132;

/*
 * What is drawn on the photograph is not themed: white marks with a dark hairline read on any
 * picture, in either theme.
 */
const MARK = '#ffffff';
const MARK_EDGE = 'rgba(12, 14, 16, 0.6)';
const SCRIM = 'rgba(12, 14, 16, 0.62)';
const MARK_STYLE: CSSProperties = {
  borderColor: MARK,
  filter: `drop-shadow(0 0 1px ${MARK_EDGE}) drop-shadow(0 0 1px ${MARK_EDGE})`,
};
const BAR_STYLE: CSSProperties = { ...MARK_STYLE, background: MARK };
const GUIDE_STYLE: CSSProperties = { background: MARK, boxShadow: `0 0 0 0.5px ${MARK_EDGE}` };

/** The point of the selection each handle sits on. */
const PLACE: Record<Handle, string> = {
  nw: 'top-0 left-0',
  n: 'top-0 left-1/2',
  ne: 'top-0 left-full',
  e: 'top-1/2 left-full',
  se: 'top-full left-full',
  s: 'top-full left-1/2',
  sw: 'top-full left-0',
  w: 'top-1/2 left-0',
};

const CURSOR: Record<Handle, string> = {
  nw: 'cursor-nwse-resize',
  se: 'cursor-nwse-resize',
  ne: 'cursor-nesw-resize',
  sw: 'cursor-nesw-resize',
  n: 'cursor-ns-resize',
  s: 'cursor-ns-resize',
  e: 'cursor-ew-resize',
  w: 'cursor-ew-resize',
};

/** Where a corner's target goes when the box is too small to hold it: wholly outside. */
const OUTSIDE: Partial<Record<Handle, string>> = {
  nw: '-translate-x-full -translate-y-full',
  ne: '-translate-y-full',
  se: '',
  sw: '-translate-x-full',
};

/** What is seen: a bracket hugging each corner, a short bar on each side. */
const SHAPE: Record<Handle, string> = {
  nw: '-top-[3px] -left-[3px] rounded-tl-[2px] border-t-[3px] border-l-[3px]',
  ne: '-top-[3px] -right-[3px] rounded-tr-[2px] border-t-[3px] border-r-[3px]',
  se: '-right-[3px] -bottom-[3px] rounded-br-[2px] border-r-[3px] border-b-[3px]',
  sw: '-bottom-[3px] -left-[3px] rounded-bl-[2px] border-b-[3px] border-l-[3px]',
  n: '-top-[3px] -left-[11px] h-[3px] w-[22px] rounded-full',
  s: 'top-0 -left-[11px] h-[3px] w-[22px] rounded-full',
  e: '-top-[11px] left-0 h-[22px] w-[3px] rounded-full',
  w: '-top-[11px] -left-[3px] h-[22px] w-[3px] rounded-full',
};

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

type Drag =
  | { kind: 'move'; pointer: number; from: Point; start: Rect }
  | { kind: 'resize'; pointer: number; handle: Handle; grip: Point; start: Rect }
  | { kind: 'draw'; pointer: number; from: Point; fromClient: Point; moved: boolean };

export type StageProps = {
  bitmap: ImageBitmap;
  name: string;
  orientation: Orientation;
  /** The selection, in pixels of the picture as shown. */
  rect: Rect;
  /** Width over height to hold the selection to, or null. */
  ratio: number | null;
  onChange: (rect: Rect) => void;
  /** A change made from the keyboard, in words for a screen reader. */
  onAnnounce: (text: string) => void;
  onError: (error: unknown) => void;
};

/**
 * The picture with the area to keep marked on it. It holds no selection of its own: it shows the
 * one it is given and reports every drag, drawn box and key as a new one.
 */
export function Stage({
  bitmap,
  name,
  orientation,
  rect,
  ratio,
  onChange,
  onAnnounce,
  onError,
}: StageProps) {
  const well = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const [room, setRoom] = useState<Size | null>(null);
  const [dragging, setDragging] = useState(false);

  const bounds = orientedSize(bitmap, orientation);
  const shown = room ? stageSize(bounds, room) : null;
  const { quarters, flipH, flipV } = orientation;
  const fail = useEffectEvent(onError);

  // The room the picture has: the well's width, and most of the window's height.
  useEffect(() => {
    const element = well.current;
    if (!element) return;
    const measure = () =>
      setRoom({
        width: element.clientWidth - WELL_PADDING * 2,
        height: clamp(window.innerHeight * 0.64, 240, 640),
      });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // The picture is drawn once per turn or mirror, never per drag: the selection is laid over it.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      let drawn: ReturnType<typeof renderToCanvas> | null = null;
      try {
        const size = previewSize(orientedSize(bitmap, { quarters, flipH, flipV }), PREVIEW_SIDE);
        drawn = renderToCanvas(bitmap, { ...size, rotate: quarters * 90, flipH, flipV });
        canvas.width = size.width;
        canvas.height = size.height;
        const context = canvas.getContext('2d');
        if (!context) throw new ToolError(s.noDrawing);
        context.drawImage(drawn, 0, 0);
      } catch (error) {
        fail(error);
      } finally {
        if (drawn) releaseCanvas(drawn);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [bitmap, quarters, flipH, flipV]);

  // The visible canvas is this component's to release.
  useEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      if (canvas) releaseCanvas(canvas);
    };
  }, []);

  function pointOf(event: { clientX: number; clientY: number }): Point {
    const box = layer.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0 };
    return toImagePoint({ x: event.clientX, y: event.clientY }, box, bounds);
  }

  function capture(event: ReactPointerEvent<HTMLElement>) {
    try {
      layer.current?.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser does not track cannot be captured; the drag still works.
    }
  }

  function report(next: Rect) {
    if (
      next.x !== rect.x ||
      next.y !== rect.y ||
      next.width !== rect.width ||
      next.height !== rect.height
    ) {
      onChange(next);
    }
  }

  function startMove(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    capture(event);
    drag.current = { kind: 'move', pointer: event.pointerId, from: pointOf(event), start: rect };
    setDragging(true);
  }

  function startResize(event: ReactPointerEvent<HTMLElement>, handle: Handle) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    capture(event);
    const at = pointOf(event);
    const on = handlePoint(rect, handle);
    // Where on the handle it was taken hold of, so the selection does not jump to the pointer.
    const grip = { x: at.x - on.x, y: at.y - on.y };
    drag.current = { kind: 'resize', pointer: event.pointerId, handle, grip, start: rect };
    setDragging(true);
  }

  function startDraw(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // A drag on the dimmed area draws, so it must not also scroll or select.
    event.preventDefault();
    capture(event);
    drag.current = {
      kind: 'draw',
      pointer: event.pointerId,
      from: pointOf(event),
      fromClient: { x: event.clientX, y: event.clientY },
      moved: false,
    };
  }

  function move(event: ReactPointerEvent<HTMLElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const at = pointOf(event);
    if (active.kind === 'move') {
      report(moveRect(active.start, at.x - active.from.x, at.y - active.from.y, bounds));
    } else if (active.kind === 'resize') {
      const to = { x: at.x - active.grip.x, y: at.y - active.grip.y };
      report(resizeRect(active.start, active.handle, to, bounds, ratio));
    } else {
      const far =
        Math.hypot(event.clientX - active.fromClient.x, event.clientY - active.fromClient.y) >
        TAP_SLOP;
      if (far && !active.moved) {
        active.moved = true;
        setDragging(true);
      }
      if (active.moved) report(drawRect(active.from, at, bounds, ratio));
    }
  }

  function finish(event: ReactPointerEvent<HTMLElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
  }

  function keys(event: KeyboardEvent<HTMLButtonElement>) {
    const arrow = ARROWS[event.key];
    if (!arrow || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    const [dx, dy] = arrow;
    const next = !event.altKey
      ? moveRect(rect, dx * step, dy * step, bounds)
      : dx !== 0
        ? setRectField(rect, 'width', rect.width + dx * step, bounds, ratio)
        : setRectField(rect, 'height', rect.height + dy * step, bounds, ratio);
    report(next);
    onAnnounce(describeRect(next));
  }

  const percent = rectPercent(rect, bounds);
  const box: CSSProperties = {
    left: `${percent.left}%`,
    top: `${percent.top}%`,
    width: `${percent.width}%`,
    height: `${percent.height}%`,
  };
  // On screen, in CSS pixels: decides which handles there is room for.
  const across = shown ? toScreenLength(rect.width, shown.width, bounds.width) : 0;
  const down = shown ? toScreenLength(rect.height, shown.height, bounds.height) : 0;
  const tight = Math.min(across, down) < TIGHT;
  const visible = HANDLES.filter((handle) => {
    if (handle.length === 2) return true;
    if (tight) return false;
    return handle === 'n' || handle === 's' ? across >= ROOMY : down >= ROOMY;
  });
  // A small picture is enlarged: show its pixels as they are, not smeared.
  const enlarged = shown !== null && shown.width > bounds.width * 2;

  return (
    <div
      ref={well}
      className="checker flex items-center justify-center overflow-hidden"
      style={{ padding: WELL_PADDING }}
    >
      <div
        data-crop-stage=""
        className="relative shrink-0 select-none"
        style={
          shown
            ? { width: shown.width, height: shown.height, WebkitTouchCallout: 'none' }
            : // One frame, before the well has been measured.
              {
                width: '100%',
                aspectRatio: `${bounds.width} / ${bounds.height}`,
                visibility: 'hidden',
              }
        }
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={s.stageLabel(name)}
          className={cx(
            'absolute inset-0 block size-full',
            enlarged && '[image-rendering:pixelated]',
          )}
        />
        {/* Everything but the selection, dimmed: one shadow, clipped to the picture. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute" style={{ ...box, boxShadow: `0 0 0 9999px ${SCRIM}` }} />
        </div>
        {/* Pointer moves and lifts from the box and its handles bubble here: one place follows every drag. */}
        <div
          ref={layer}
          className="absolute inset-0 cursor-crosshair touch-none"
          onPointerDown={startDraw}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={finish}
          onLostPointerCapture={finish}
        >
          <div data-crop-box="" className="absolute" style={box}>
            {/*
              The button is the whole selection and never smaller than 24 px a side, so a sliver
              is still something to take hold of and to focus.
            */}
            <button
              type="button"
              aria-label={s.cropLabel(describeRect(rect))}
              aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown"
              className="peer absolute top-1/2 left-1/2 block size-full min-h-6 min-w-6 -translate-x-1/2 -translate-y-1/2 cursor-move touch-none p-0 outline-none"
              onPointerDown={startMove}
              onKeyDown={keys}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 block outline-offset-4 outline-accent peer-focus-visible:outline-2"
              style={{ boxShadow: `0 0 0 1px ${MARK}, 0 0 0 2px ${MARK_EDGE}` }}
            >
              {Math.min(across, down) >= 48 ? (
                <span
                  className={cx(
                    'absolute inset-0 block glide',
                    dragging ? 'opacity-90' : 'opacity-45',
                  )}
                >
                  <span className="absolute inset-y-0 left-1/3 w-px" style={GUIDE_STYLE} />
                  <span className="absolute inset-y-0 left-2/3 w-px" style={GUIDE_STYLE} />
                  <span className="absolute inset-x-0 top-1/3 h-px" style={GUIDE_STYLE} />
                  <span className="absolute inset-x-0 top-2/3 h-px" style={GUIDE_STYLE} />
                </span>
              ) : null}
            </span>
            {visible.map((handle) => (
              <span
                key={handle}
                aria-hidden="true"
                data-crop-handle={handle}
                title={s.handle}
                className={cx('absolute size-0', PLACE[handle])}
                onPointerDown={(event) => startResize(event, handle)}
              >
                {/* What is taken hold of: 28 px under a mouse, 44 px under a finger. */}
                <span
                  className={cx(
                    'absolute top-0 left-0 size-7 touch-none max-sm:size-11 pointer-coarse:size-11',
                    tight ? OUTSIDE[handle] : '-translate-x-1/2 -translate-y-1/2',
                    CURSOR[handle],
                  )}
                />
                <span
                  className={cx(
                    'pointer-events-none absolute block',
                    SHAPE[handle],
                    // Shorter arms on a small box, so four brackets do not close into a frame.
                    handle.length === 2 && (tight ? 'size-[10px]' : 'size-[18px]'),
                  )}
                  style={handle.length === 2 ? MARK_STYLE : BAR_STYLE}
                />
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
