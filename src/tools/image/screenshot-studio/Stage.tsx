'use client';

import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { releaseCanvas, renderToCanvas } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { clamp } from '@/lib/format';
import { drawStudio, type MarksPainter, type RedactStyle, type ScreenImage } from './draw';
import {
  stageSize,
  type Backdrop,
  type BarStyle,
  type Layout,
  type Marks,
  type Metrics,
  type Size,
} from './logic';
import { s } from './strings';

/** The longest side the screenshot is drawn at on the stage. The saved file uses the original. */
const PREVIEW_SIDE = 2400;
/** Room kept around the picture, so handles on its very edge can still be taken hold of. */
const WELL_PADDING = 16;

export type StageProps = {
  bitmap: ImageBitmap;
  name: string;
  layout: Layout;
  backdrop: Backdrop;
  bar: BarStyle;
  redact: RedactStyle;
  marks: Marks;
  metrics: Metrics;
  /** What draws the marks, once the annotation code has arrived. */
  painter: MarksPainter | null;
  onError: (error: unknown) => void;
  /** Laid over the picture, exactly its size: the layer that takes the pointer. */
  children?: ReactNode;
};

/**
 * The picture as it will be saved, at a size that fits the page. It is redrawn by the code that
 * draws the saved file, from the same numbers, so the two cannot differ.
 */
export function Stage({
  bitmap,
  name,
  layout,
  backdrop,
  bar,
  redact,
  marks,
  metrics,
  painter,
  onError,
  children,
}: StageProps) {
  const well = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** The screenshot at stage size, made once per picture. */
  const shrunk = useRef<Shrunk | null>(null);
  const [room, setRoom] = useState<Size | null>(null);

  const shown = room ? stageSize(layout.canvas, room) : null;
  const shownWidth = shown?.width ?? 0;
  const shownHeight = shown?.height ?? 0;
  const fail = useEffectEvent(onError);

  // The room the picture has: the well's width, and most of the window's height.
  useEffect(() => {
    const element = well.current;
    if (!element) return;
    const measure = () =>
      setRoom({
        width: Math.max(1, element.clientWidth - WELL_PADDING * 2),
        height: clamp(window.innerHeight * 0.62, 220, 620),
      });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // One repaint per frame at most, however many pointer moves fall inside it.
  useEffect(() => {
    if (shownWidth === 0 || shownHeight === 0) return;
    const frame = requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        const density = Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.max(1, Math.round(shownWidth * density));
        const height = Math.max(1, Math.round(shownHeight * density));
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) throw new ToolError(s.noDrawing);
        drawStudio(
          context,
          {
            layout,
            backdrop,
            bar,
            redact,
            marks,
            metrics,
            screen: previewOf(bitmap, shrunk),
            flatten: null,
          },
          width / layout.canvas.width,
          height / layout.canvas.height,
          painter,
        );
      } catch (error) {
        fail(error);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [bitmap, layout, backdrop, bar, redact, marks, metrics, painter, shownWidth, shownHeight]);

  // The canvases made here are this component's to release.
  useEffect(() => {
    const canvas = canvasRef.current;
    const kept = shrunk;
    return () => {
      if (canvas) releaseCanvas(canvas);
      if (kept.current) releaseCanvas(kept.current.canvas);
      kept.current = null;
    };
  }, []);

  return (
    <div
      ref={well}
      className="checker flex items-center justify-center overflow-hidden"
      style={{ padding: WELL_PADDING }}
    >
      <div
        data-studio-stage=""
        className="relative shrink-0 shadow-lift select-none"
        style={
          shown
            ? { width: shown.width, height: shown.height, WebkitTouchCallout: 'none' }
            : // One frame, before the well has been measured.
              {
                width: '100%',
                aspectRatio: `${layout.canvas.width} / ${layout.canvas.height}`,
                visibility: 'hidden',
              }
        }
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={s.stageLabel(name, marks.length)}
          className="absolute inset-0 block size-full"
        />
        {children}
      </div>
    </div>
  );
}

type Shrunk = { of: ImageBitmap; canvas: ReturnType<typeof renderToCanvas> };

/** The screenshot in a form quick to redraw on every frame of a drag: itself, or a smaller copy. */
function previewOf(bitmap: ImageBitmap, kept: { current: Shrunk | null }): ScreenImage {
  const longest = Math.max(bitmap.width, bitmap.height);
  if (longest <= PREVIEW_SIDE) {
    if (kept.current) releaseCanvas(kept.current.canvas);
    kept.current = null;
    return { image: bitmap, width: bitmap.width, height: bitmap.height };
  }
  if (kept.current?.of !== bitmap) {
    if (kept.current) releaseCanvas(kept.current.canvas);
    const scale = PREVIEW_SIDE / longest;
    kept.current = {
      of: bitmap,
      canvas: renderToCanvas(bitmap, {
        width: Math.max(1, Math.round(bitmap.width * scale)),
        height: Math.max(1, Math.round(bitmap.height * scale)),
      }),
    };
  }
  const { canvas } = kept.current;
  return { image: canvas, width: canvas.width, height: canvas.height };
}
