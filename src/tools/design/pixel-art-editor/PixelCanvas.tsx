'use client';

import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { composite, EMPTY, type Cell, type Drawing } from './logic';
import { s } from './strings';

/** The canvas is drawn this many device pixels across at most, whatever the grid size. */
const TARGET = 512;
const CHECK_LIGHT = '#ffffff';
const CHECK_DARK = '#d4d4d8';

export function cellSize(drawing: Pick<Drawing, 'width' | 'height'>): number {
  return Math.max(2, Math.floor(TARGET / Math.max(drawing.width, drawing.height)));
}

function paint(
  context: CanvasRenderingContext2D,
  drawing: Drawing,
  cell: number,
  grid: boolean,
  cursor: Cell | null,
  anchor: Cell | null,
) {
  const { width, height } = drawing;
  const pixels = composite(drawing);
  const half = cell / 2;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const color = pixels[y * width + x] ?? EMPTY;
      const left = x * cell;
      const top = y * cell;
      if (color === EMPTY) {
        context.fillStyle = CHECK_LIGHT;
        context.fillRect(left, top, cell, cell);
        context.fillStyle = CHECK_DARK;
        context.fillRect(left, top, half, half);
        context.fillRect(left + half, top + half, cell - half, cell - half);
      } else {
        context.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
        context.fillRect(left, top, cell, cell);
      }
    }
  }
  if (grid && cell >= 6) {
    context.strokeStyle = 'rgba(0, 0, 0, 0.18)';
    context.lineWidth = 1;
    context.beginPath();
    for (let x = 1; x < width; x += 1) {
      context.moveTo(x * cell + 0.5, 0);
      context.lineTo(x * cell + 0.5, height * cell);
    }
    for (let y = 1; y < height; y += 1) {
      context.moveTo(0, y * cell + 0.5);
      context.lineTo(width * cell, y * cell + 0.5);
    }
    context.stroke();
  }
  const mark = (target: Cell, dashed: boolean) => {
    const [x, y] = target;
    context.save();
    context.setLineDash(dashed ? [3, 3] : []);
    context.lineWidth = 2;
    context.strokeStyle = '#000000';
    context.strokeRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
    context.strokeStyle = '#ffffff';
    context.strokeRect(x * cell + 3, y * cell + 3, Math.max(0, cell - 6), Math.max(0, cell - 6));
    context.restore();
  };
  if (anchor) mark(anchor, true);
  if (cursor) mark(cursor, false);
}

export type PixelCanvasProps = {
  drawing: Drawing;
  grid: boolean;
  /** Shown only while the canvas has keyboard focus. */
  cursor: Cell | null;
  anchor: Cell | null;
  describedBy: string;
  onDown: (cell: Cell) => void;
  onMove: (cell: Cell) => void;
  onUp: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLCanvasElement>) => void;
  onFocusChange: (focused: boolean) => void;
};

export function PixelCanvas({
  drawing,
  grid,
  cursor,
  anchor,
  describedBy,
  onDown,
  onMove,
  onUp,
  onKeyDown,
  onFocusChange,
}: PixelCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cell = cellSize(drawing);

  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (context) paint(context, drawing, cell, grid, cursor, anchor);
  }, [drawing, cell, grid, cursor, anchor]);

  const cellAt = (event: PointerEvent<HTMLCanvasElement>): Cell => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = Math.floor(((event.clientX - box.left) / Math.max(1, box.width)) * drawing.width);
    const y = Math.floor(((event.clientY - box.top) / Math.max(1, box.height)) * drawing.height);
    return [
      Math.min(drawing.width - 1, Math.max(0, x)),
      Math.min(drawing.height - 1, Math.max(0, y)),
    ];
  };

  return (
    <canvas
      ref={ref}
      width={drawing.width * cell}
      height={drawing.height * cell}
      tabIndex={0}
      role="application"
      aria-label={s.canvasLabel(drawing.width, drawing.height)}
      aria-describedby={describedBy}
      className="mx-auto block h-auto w-full cursor-crosshair touch-none rounded-sm border border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      style={{ maxWidth: drawing.width * cell, imageRendering: 'pixelated' }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        onDown(cellAt(event));
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) onMove(cellAt(event));
      }}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onLostPointerCapture={onUp}
      onKeyDown={onKeyDown}
      onFocus={() => onFocusChange(true)}
      onBlur={() => onFocusChange(false)}
    />
  );
}
