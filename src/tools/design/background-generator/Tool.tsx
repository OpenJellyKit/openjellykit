'use client';

import { useEffect, useRef } from 'react';
import { withAlpha } from '@/engines/css-effects';
import { ToolError } from '@/lib/errors';
import { releaseCanvas } from '@/lib/files';
import { VisualShell } from '@/shells';
import {
  assertDrawable,
  canvasSize,
  filename,
  gradientLine,
  meshPoints,
  noiseTile,
  palette,
  patternTile,
  requestedSize,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const KIND_NAMES = { gradient: s.gradient, mesh: s.mesh, noise: s.noise, pattern: s.pattern };
const NOISE_TILE = 256;

type GrainCache = { size: number; amount: number; image: ImageData };

function makeTile(side: number): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  tile.width = side;
  tile.height = side;
  return tile;
}

function fillWithTile(
  context: CanvasRenderingContext2D,
  tile: HTMLCanvasElement,
  width: number,
  height: number,
  angle = 0,
) {
  const pattern = context.createPattern(tile, 'repeat');
  if (!pattern) return;
  if (angle % 360 !== 0 && typeof pattern.setTransform === 'function') {
    pattern.setTransform(new DOMMatrix().rotate(angle));
  }
  context.fillStyle = pattern;
  context.fillRect(0, 0, width, height);
}

function drawPattern(context: CanvasRenderingContext2D, values: Options, w: number, h: number) {
  context.fillStyle = values.background;
  context.fillRect(0, 0, w, h);
  const { tile: side, shapes } = patternTile(values);
  const tile = makeTile(side);
  try {
    const ink = tile.getContext('2d');
    if (!ink) throw new ToolError(s.noCanvas);
    ink.fillStyle = values.ink;
    for (const shape of shapes) {
      if (shape.type === 'rect') {
        ink.fillRect(shape.x, shape.y, shape.width, shape.height);
      } else {
        ink.beginPath();
        ink.arc(shape.cx, shape.cy, shape.r, 0, Math.PI * 2);
        ink.fill();
      }
    }
    fillWithTile(context, tile, w, h, values.pattern === 'checks' ? 0 : values.angle);
  } finally {
    releaseCanvas(tile);
  }
}

function drawGrain(
  context: CanvasRenderingContext2D,
  amount: number,
  w: number,
  h: number,
  cache: { current: GrainCache | null },
) {
  if (amount <= 0) return;
  if (cache.current?.size !== NOISE_TILE || cache.current.amount !== amount) {
    cache.current = {
      size: NOISE_TILE,
      amount,
      image: new ImageData(noiseTile(NOISE_TILE, amount), NOISE_TILE, NOISE_TILE),
    };
  }
  const tile = makeTile(NOISE_TILE);
  try {
    const pixels = tile.getContext('2d');
    if (!pixels) return;
    pixels.putImageData(cache.current.image, 0, 0);
    fillWithTile(context, tile, w, h);
  } finally {
    releaseCanvas(tile);
  }
}

function draw(
  context: CanvasRenderingContext2D,
  values: Options,
  grainCache: { current: GrainCache | null },
) {
  const { width: w, height: h } = assertDrawable(values);
  const colors = palette(values);
  switch (values.kind) {
    case 'gradient': {
      const { x0, y0, x1, y1 } = gradientLine(w, h, values.angle);
      const gradient = context.createLinearGradient(x0, y0, x1, y1);
      colors.forEach((color, index) => gradient.addColorStop(index / (colors.length - 1), color));
      context.fillStyle = gradient;
      context.fillRect(0, 0, w, h);
      break;
    }
    case 'mesh': {
      context.fillStyle = colors[0] ?? '#000000';
      context.fillRect(0, 0, w, h);
      const reach = Math.max(w, h);
      for (const point of meshPoints(colors, values.seed)) {
        const x = point.x * w;
        const y = point.y * h;
        const spot = context.createRadialGradient(x, y, 0, x, y, point.radius * reach);
        spot.addColorStop(0, point.color);
        // Fading to the same color at zero opacity avoids a grey fringe.
        spot.addColorStop(1, withAlpha(point.color, 0));
        context.fillStyle = spot;
        context.fillRect(0, 0, w, h);
      }
      break;
    }
    case 'noise':
      context.fillStyle = values.noiseBase;
      context.fillRect(0, 0, w, h);
      break;
    case 'pattern':
      drawPattern(context, values, w, h);
      break;
  }
  drawGrain(context, values.grain, w, h, grainCache);
}

export default function BackgroundGenerator() {
  const grainCache = useRef<GrainCache | null>(null);
  useEffect(
    () => () => {
      grainCache.current = null;
    },
    [],
  );

  return (
    <VisualShell
      fields={fields}
      canvas={{
        size: (values) => canvasSize(values),
        draw: (context, values) => draw(context, values, grainCache),
        filename: (values) => filename(values),
        formats: ['png', 'jpeg'],
        alt: (values) => {
          const { width, height } = requestedSize(values);
          return s.alt(KIND_NAMES[values.kind].toLowerCase(), width, height);
        },
      }}
    />
  );
}
