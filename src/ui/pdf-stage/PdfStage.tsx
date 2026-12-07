'use client';

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  ALL_HANDLES,
  CORNER_HANDLES,
  growMark,
  isUsable,
  markBetween,
  moveMark,
  nudgeMark,
  resizeMark,
  type Direction,
  type Handle,
  type Mark,
  type Point,
} from '@/engines/page-marks';
import { cx } from '@/lib/cx';
import { isAbortError } from '@/lib/errors';
import type { PDFDocumentProxy } from '@/lib/vendor/pdfjs';
import { s } from '@/strings/ui/pdf-stage';
import { drawPage, releaseCanvas, type ShownSize } from './render';

/** One box on the page, as the stage shows it. */
export type StageMark = {
  id: string;
  mark: Mark;
  /** Its accessible name: "Signature 1", "Redaction 3". */
  label: string;
  /** Width over height in fractions to hold it to while resizing (`fractionRatio`). */
  ratio?: number;
  /** Which handles it has. Default: the four corners. */
  handles?: 'corners' | 'all';
};

export type PdfStageProps = {
  pdf: PDFDocumentProxy;
  /** One-based. */
  pageNumber: number;
  /** The accessible name of the page picture: "Page 2 of 5". */
  label: string;
  marks: readonly StageMark[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Called as a mark is dragged, resized or moved with the keyboard. */
  onChange: (id: string, mark: Mark) => void;
  onRemove: (id: string) => void;
  /** A drag across empty paper made this rectangle (a redaction box). */
  onDraw?: (mark: Mark) => void;
  /** Empty paper was tapped or clicked here (place a signature). */
  onPlace?: (point: Point) => void;
  /** What a mark looks like inside its frame. */
  renderMark: (mark: StageMark, selected: boolean) => ReactNode;
  /** The page's shown size in points, as soon as it is known. */
  onShown?: (size: ShownSize) => void;
  /** The page could not be drawn. */
  onError?: (error: unknown) => void;
  className?: string;
};

/** Sharper than this buys nothing on screen and costs memory on phones. */
const MOST_DEVICE_PIXELS = 3;
/** A preview never needs more than this many pixels, whatever the screen. */
const MOST_PREVIEW_PIXELS = 6_000_000;
/** One arrow key, and one with Shift, as fractions of the page. */
const STEP = 0.005;
const BIG_STEP = 0.025;
/** A pointer that moved less than this (in CSS pixels) tapped; it did not drag. */
const TAP_SLOP = 4;

// Paper stays white in both themes, so what is drawn on it uses fixed on-paper colours.
const FRAME = '#0b6e6a';
const PAPER = '#ffffff';

const ARROWS: Record<string, Direction> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

const HANDLE_PLACE: Record<Handle, string> = {
  nw: 'left-0 top-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize',
  n: 'left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize',
  ne: 'right-0 top-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize',
  e: 'right-0 top-1/2 translate-x-1/2 -translate-y-1/2 cursor-ew-resize',
  se: 'right-0 bottom-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize',
  s: 'left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2 cursor-ns-resize',
  sw: 'left-0 bottom-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize',
  w: 'left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize',
};

type Drag =
  | { kind: 'move'; id: string; pointer: number; from: Point; start: Mark }
  | { kind: 'resize'; id: string; pointer: number; from: Point; start: Mark; handle: Handle }
  | { kind: 'paper'; pointer: number; from: Point; fromClient: Point; moved: boolean };

const percent = (value: number) => `${value * 100}%`;
const whole = (value: number) => Math.round(value * 100);

/**
 * One page of a PDF, drawn to fit its column, with boxes on it that a person
 * selects, drags, resizes and removes, by pointer, finger or keyboard. The
 * stage holds no boxes of its own: it shows the ones it is given and reports
 * every change, so the tool decides what a box is.
 */
export function PdfStage({
  pdf,
  pageNumber,
  label,
  marks,
  selected,
  onSelect,
  onChange,
  onRemove,
  onDraw,
  onPlace,
  renderMark,
  onShown,
  onError,
  className,
}: PdfStageProps) {
  const frame = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [width, setWidth] = useState(0);
  const [shown, setShown] = useState<ShownSize | null>(null);
  const [drawn, setDrawn] = useState<{ pdf: PDFDocumentProxy; page: number } | null>(null);
  const [ghost, setGhost] = useState<Mark | null>(null);
  const [said, setSaid] = useState('');
  // The callbacks as they are now, for effects that must not restart when a parent re-renders.
  const latest = useRef({ onShown, onError });
  useEffect(() => {
    latest.current = { onShown, onError };
  });

  // The column's width decides how many pixels the page is drawn with.
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => setWidth(Math.round(element.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Draw the page whenever the document, the page or the width changes. It is drawn off
  // screen and swapped in whole, so the old picture stays up until the new one is ready.
  useEffect(() => {
    if (width <= 0) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const ratio = Math.min(MOST_DEVICE_PIXELS, window.devicePixelRatio || 1);
      drawPage(
        pdf,
        pageNumber,
        (size) => {
          setShown(size);
          latest.current.onShown?.(size);
          const aspect = size.height / size.width;
          const across = Math.min(width * ratio, Math.sqrt(MOST_PREVIEW_PIXELS / aspect));
          return { width: across, height: across * aspect };
        },
        controller.signal,
      ).then(
        ({ canvas }) => {
          const target = paper.current;
          const context = target?.getContext('2d');
          if (target && context && !controller.signal.aborted) {
            target.width = canvas.width;
            target.height = canvas.height;
            context.drawImage(canvas, 0, 0);
            setDrawn({ pdf, page: pageNumber });
          }
          releaseCanvas(canvas);
        },
        (error: unknown) => {
          if (controller.signal.aborted || isAbortError(error)) return;
          latest.current.onError?.(error);
        },
      );
      // A resize settles before the page is drawn again; a new page is drawn at once.
    }, 60);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [pdf, pageNumber, width]);

  // The visible canvas is this component's to release.
  useEffect(() => {
    const canvas = paper.current;
    return () => releaseCanvas(canvas);
  }, []);

  function pointOf(event: { clientX: number; clientY: number }): Point {
    const rect = layer.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
    };
  }

  function capture(event: ReactPointerEvent<HTMLElement>) {
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser does not track cannot be captured; the drag still works.
    }
  }

  function startMove(event: ReactPointerEvent<HTMLElement>, item: StageMark) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    capture(event);
    onSelect(item.id);
    drag.current = {
      kind: 'move',
      id: item.id,
      pointer: event.pointerId,
      from: pointOf(event),
      start: item.mark,
    };
  }

  function startResize(event: ReactPointerEvent<HTMLElement>, item: StageMark, handle: Handle) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    capture(event);
    drag.current = {
      kind: 'resize',
      id: item.id,
      pointer: event.pointerId,
      from: pointOf(event),
      start: item.mark,
      handle,
    };
  }

  function startPaper(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (onDraw) {
      // A drag on paper draws, so it must not also scroll or select text.
      event.preventDefault();
      capture(event);
    }
    drag.current = {
      kind: 'paper',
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
    if (active.kind === 'paper') {
      const far =
        Math.hypot(event.clientX - active.fromClient.x, event.clientY - active.fromClient.y) >
        TAP_SLOP;
      if (far) active.moved = true;
      if (onDraw && active.moved) setGhost(markBetween(active.from, at));
      return;
    }
    const dx = at.x - active.from.x;
    const dy = at.y - active.from.y;
    if (active.kind === 'move') {
      onChange(active.id, moveMark(active.start, dx, dy));
    } else {
      const item = marks.find((each) => each.id === active.id);
      onChange(active.id, resizeMark(active.start, active.handle, dx, dy, { ratio: item?.ratio }));
    }
  }

  function finish(event: ReactPointerEvent<HTMLElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    drag.current = null;
    if (active.kind !== 'paper') return;
    setGhost(null);
    if (event.type !== 'pointerup') return;
    const at = pointOf(event);
    if (active.moved && onDraw) {
      const made = markBetween(active.from, at);
      if (isUsable(made)) onDraw(made);
      return;
    }
    if (!active.moved) {
      if (onPlace) onPlace(at);
      else onSelect(null);
    }
  }

  function keys(event: ReactKeyboardEvent<HTMLButtonElement>, item: StageMark) {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      setSaid(s.markRemoved(item.label));
      onRemove(item.id);
      // The button is about to go; the keyboard stays on the page it was on.
      frame.current?.focus();
      return;
    }
    if (event.key === 'Escape') {
      onSelect(null);
      return;
    }
    const direction = ARROWS[event.key];
    if (!direction || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    const step = event.shiftKey ? BIG_STEP : STEP;
    const next = event.altKey
      ? growMark(item.mark, direction, step, { ratio: item.ratio })
      : nudgeMark(item.mark, direction, step);
    onChange(item.id, next);
    setSaid(
      s.markAt(item.label, whole(next.x), whole(next.y), whole(next.width), whole(next.height)),
    );
  }

  const aspect = shown ? `${shown.width} / ${shown.height}` : '210 / 297';
  const readyPage = drawn && drawn.pdf === pdf ? drawn.page : null;

  return (
    <div
      ref={frame}
      tabIndex={-1}
      data-stage=""
      data-stage-page={readyPage ?? undefined}
      aria-busy={readyPage !== pageNumber}
      className={cx(
        'relative mx-auto w-full overflow-hidden rounded-sm border border-line-strong shadow-lift select-none',
        className,
      )}
      style={{ aspectRatio: aspect, background: PAPER, WebkitTouchCallout: 'none' }}
    >
      <canvas
        ref={paper}
        role="img"
        aria-label={label}
        className="absolute inset-0 block size-full"
      />
      {/* Pointer moves and lifts from a mark or a handle bubble here, so one place follows every drag. */}
      <div
        ref={layer}
        data-stage-layer=""
        className={cx('absolute inset-0', onDraw ? 'cursor-crosshair touch-none' : 'touch-pan-y')}
        onPointerDown={startPaper}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
      >
        {marks.map((item) => {
          const active = item.id === selected;
          const handles = item.handles === 'all' ? ALL_HANDLES : CORNER_HANDLES;
          return (
            <div
              key={item.id}
              data-stage-mark={item.id}
              className="absolute"
              style={{
                left: percent(item.mark.x),
                top: percent(item.mark.y),
                width: percent(item.mark.width),
                height: percent(item.mark.height),
              }}
            >
              {/*
                The button is the whole mark, and never smaller than 24 px a side: a date or a
                thin box is still a target a finger can hit. What the mark looks like, and its
                frame, are drawn beside it at the mark's true size.
              */}
              <button
                type="button"
                aria-label={item.label}
                aria-pressed={active}
                aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Delete"
                className="peer absolute top-1/2 left-1/2 block size-full min-h-6 min-w-6 -translate-x-1/2 -translate-y-1/2 cursor-move touch-none p-0 outline-none"
                onPointerDown={(event) => startMove(event, item)}
                onFocus={() => onSelect(item.id)}
                onKeyDown={(event) => keys(event, item)}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 block outline-offset-2 peer-focus-visible:outline-2"
                style={{
                  outlineColor: FRAME,
                  boxShadow: active ? `0 0 0 2px ${FRAME}` : undefined,
                }}
              >
                {renderMark(item, active)}
              </span>
              {active
                ? handles.map((handle) => (
                    <span
                      key={handle}
                      aria-hidden="true"
                      data-stage-handle={handle}
                      title={s.handle}
                      className={cx(
                        // 12 px to look at, 28 px to take hold of, under a pointer or a finger.
                        'absolute size-3 touch-none rounded-full border-2 before:absolute before:-inset-2 before:content-[""]',
                        HANDLE_PLACE[handle],
                      )}
                      style={{ background: PAPER, borderColor: FRAME }}
                      onPointerDown={(event) => startResize(event, item, handle)}
                    />
                  ))
                : null}
            </div>
          );
        })}
        {ghost ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute border-2 border-dashed"
            style={{
              left: percent(ghost.x),
              top: percent(ghost.y),
              width: percent(ghost.width),
              height: percent(ghost.height),
              borderColor: FRAME,
            }}
          />
        ) : null}
      </div>
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}
