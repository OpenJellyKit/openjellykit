'use client';

import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { releaseCanvas } from '@/lib/files';
import { composite, EMPTY, type Cell, type Drawing } from './logic';
import { s } from './strings';

/** The canvas is drawn this many device pixels across at most, whatever the grid size. */
const TARGET = 512;
const CHECK_LIGHT = '#ffffff';
const CHECK_DARK = '#d4d4d8';
const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 0x04;

type ScratchSurface = {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  imageData: ImageData;
  u32: Uint32Array;
  width: number;
  height: number;
};

type CheckerCache = {
  context: CanvasRenderingContext2D;
  cell: number;
  tile: HTMLCanvasElement;
  pattern: CanvasPattern | null;
};

export function cellSize(drawing: Pick<Drawing, 'width' | 'height'>): number {
  return Math.max(2, Math.floor(TARGET / Math.max(drawing.width, drawing.height)));
}

function makeCheckerCache(context: CanvasRenderingContext2D, cell: number): CheckerCache | null {
  const tile = document.createElement('canvas');
  tile.width = cell;
  tile.height = cell;
  const tileContext = tile.getContext('2d');
  if (!tileContext) {
    releaseCanvas(tile);
    return null;
  }
  const half = cell / 2;
  tileContext.fillStyle = CHECK_LIGHT;
  tileContext.fillRect(0, 0, cell, cell);
  tileContext.fillStyle = CHECK_DARK;
  tileContext.fillRect(0, 0, half, half);
  tileContext.fillRect(half, half, cell - half, cell - half);
  return { context, cell, tile, pattern: context.createPattern(tile, 'repeat') };
}

function getScratch(
  existing: ScratchSurface | null,
  width: number,
  height: number,
): ScratchSurface | null {
  if (existing && existing.width === width && existing.height === height) return existing;
  releaseCanvas(existing?.canvas);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    releaseCanvas(canvas);
    return null;
  }
  const imageData = context.createImageData(width, height);
  return {
    canvas,
    context,
    imageData,
    u32: new Uint32Array(imageData.data.buffer),
    width,
    height,
  };
}

function writePixels(scratch: ScratchSurface, pixels: Int32Array): void {
  if (IS_LITTLE_ENDIAN) {
    const { u32 } = scratch;
    for (let i = 0; i < pixels.length; i += 1) {
      const color = pixels[i]!;
      u32[i] =
        color === EMPTY
          ? 0
          : 0xff000000 |
            ((color & 0x0000ff) << 16) |
            (color & 0x00ff00) |
            ((color >> 16) & 0x0000ff);
    }
    return;
  }
  const { data } = scratch.imageData;
  for (let i = 0; i < pixels.length; i += 1) {
    const color = pixels[i]!;
    const offset = i * 4;
    if (color === EMPTY) {
      data[offset] = 0;
      data[offset + 1] = 0;
      data[offset + 2] = 0;
      data[offset + 3] = 0;
    } else {
      data[offset] = (color >> 16) & 255;
      data[offset + 1] = (color >> 8) & 255;
      data[offset + 2] = color & 255;
      data[offset + 3] = 255;
    }
  }
}

function paint(
  context: CanvasRenderingContext2D,
  drawing: Drawing,
  cell: number,
  grid: boolean,
  cursor: Cell | null,
  anchor: Cell | null,
  scratch: ScratchSurface,
  checker: CanvasPattern | null,
) {
  const { width, height } = drawing;
  const displayWidth = width * cell;
  const displayHeight = height * cell;

  context.fillStyle = checker ?? CHECK_LIGHT;
  context.fillRect(0, 0, displayWidth, displayHeight);

  writePixels(scratch, composite(drawing));
  scratch.context.putImageData(scratch.imageData, 0, 0);
  context.imageSmoothingEnabled = false;
  context.drawImage(scratch.canvas, 0, 0, displayWidth, displayHeight);

  if (grid && cell >= 6) {
    context.strokeStyle = 'rgba(0, 0, 0, 0.18)';
    context.lineWidth = 1;
    context.beginPath();
    for (let x = 1; x < width; x += 1) {
      context.moveTo(x * cell + 0.5, 0);
      context.lineTo(x * cell + 0.5, displayHeight);
    }
    for (let y = 1; y < height; y += 1) {
      context.moveTo(0, y * cell + 0.5);
      context.lineTo(displayWidth, y * cell + 0.5);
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
  const scratchRef = useRef<ScratchSurface | null>(null);
  const checkerRef = useRef<CheckerCache | null>(null);
  const cell = cellSize(drawing);

  useEffect(() => {
    const display = ref.current;
    return () => {
      releaseCanvas(display);
      releaseCanvas(scratchRef.current?.canvas);
      scratchRef.current = null;
      releaseCanvas(checkerRef.current?.tile);
      checkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const displayWidth = drawing.width * cell;
    const displayHeight = drawing.height * cell;
    if (canvas.width !== displayWidth) canvas.width = displayWidth;
    if (canvas.height !== displayHeight) canvas.height = displayHeight;
    const context = canvas.getContext('2d');
    if (!context) return;
    const scratch = getScratch(scratchRef.current, drawing.width, drawing.height);
    scratchRef.current = scratch;
    if (!scratch) return;
    if (checkerRef.current?.context !== context || checkerRef.current.cell !== cell) {
      releaseCanvas(checkerRef.current?.tile);
      checkerRef.current = makeCheckerCache(context, cell);
    }
    paint(
      context,
      drawing,
      cell,
      grid,
      cursor,
      anchor,
      scratch,
      checkerRef.current?.pattern ?? null,
    );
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
