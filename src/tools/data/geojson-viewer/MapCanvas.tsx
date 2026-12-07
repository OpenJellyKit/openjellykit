'use client';

import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { releaseCanvas } from '@/lib/files';
import {
  fitView,
  graticule,
  hitTest,
  projectFeatures,
  type Parsed,
  type ScreenFeature,
} from './logic';
import { s } from './strings';

/*
 * The map is drawn in two layers: every feature once into an offscreen canvas,
 * then that image plus the highlighted feature on each change of focus. Moving
 * the pointer over a large file therefore repaints one feature, not all of them.
 */

// iOS Safari hands back a blank canvas past about 16.7 million pixels; keep well under.
const MAX_SIDE_PX = 4096;
const TOLERANCE_PX = 5;

type Palette = {
  surface: string;
  grid: string;
  label: string;
  fill: string;
  stroke: string;
  highlight: string;
};

const FALLBACK: Palette = {
  surface: '#ffffff',
  grid: '#e3e6ea',
  label: '#5b6370',
  fill: 'rgba(11, 124, 120, 0.18)',
  stroke: '#0b7c78',
  highlight: '#1d2430',
};

function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    surface: token('--surface', FALLBACK.surface),
    grid: token('--line', FALLBACK.grid),
    label: token('--ink-faint', FALLBACK.label),
    fill: token('--accent-soft', FALLBACK.fill),
    stroke: token('--accent', FALLBACK.stroke),
    highlight: token('--ink', FALLBACK.highlight),
  };
}

/** Sets a color, keeping a plain fallback where a browser cannot parse the token's syntax. */
function paint(
  context: CanvasRenderingContext2D,
  key: 'fillStyle' | 'strokeStyle',
  color: string,
  fallback: string,
) {
  context[key] = fallback;
  context[key] = color;
}

function usePalette(): Palette {
  const [palette, setPalette] = useState<Palette>(FALLBACK);
  useEffect(() => {
    const update = () => setPalette(readPalette());
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class'],
    });
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', update);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', update);
    };
  }, []);
  return palette;
}

function useWidth(element: HTMLElement | null): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!element) return;
    // The observer reports the current size as soon as it starts observing.
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return width;
}

function tracePolygon(context: CanvasRenderingContext2D, rings: [number, number][][]) {
  for (const ring of rings) {
    ring.forEach(([x, y], i) => (i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
    context.closePath();
  }
}

function traceLine(context: CanvasRenderingContext2D, line: [number, number][]) {
  line.forEach(([x, y], i) => (i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
}

function drawFeature(
  context: CanvasRenderingContext2D,
  feature: ScreenFeature,
  palette: Palette,
  highlighted: boolean,
) {
  const strokeColor = highlighted ? palette.highlight : palette.stroke;
  const strokeFallback = highlighted ? FALLBACK.highlight : FALLBACK.stroke;
  for (const rings of feature.polygons) {
    context.beginPath();
    tracePolygon(context, rings);
    paint(context, 'fillStyle', palette.fill, FALLBACK.fill);
    context.fill('evenodd');
    paint(context, 'strokeStyle', strokeColor, strokeFallback);
    context.lineWidth = highlighted ? 3 : 1.5;
    context.stroke();
  }
  for (const line of feature.lines) {
    context.beginPath();
    traceLine(context, line);
    paint(context, 'strokeStyle', strokeColor, strokeFallback);
    context.lineWidth = highlighted ? 4 : 2;
    context.stroke();
  }
  for (const [x, y] of feature.points) {
    context.beginPath();
    context.arc(x, y, highlighted ? 6 : 4, 0, Math.PI * 2);
    paint(context, 'fillStyle', strokeColor, strokeFallback);
    context.fill();
    paint(context, 'strokeStyle', palette.surface, FALLBACK.surface);
    context.lineWidth = 1.5;
    context.stroke();
  }
}

export function MapCanvas({
  parsed,
  active,
  onHover,
  onSelect,
}: {
  parsed: Parsed;
  /** The feature to highlight, by index in `parsed.features`. */
  active: number | null;
  onHover: (index: number | null) => void;
  onSelect: (index: number | null) => void;
}) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const width = useWidth(box);
  const height = Math.round(Math.min(560, Math.max(240, width * 0.62)));
  const palette = usePalette();
  const ratio = Math.min(
    typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1,
    2,
    MAX_SIDE_PX / Math.max(width, height, 1),
  );

  const view = useMemo(
    () => (parsed.bbox && width > 0 ? fitView(parsed.bbox, width, height) : null),
    [parsed.bbox, width, height],
  );
  const scene = useMemo(
    () => (view ? projectFeatures(view, parsed.features) : []),
    [view, parsed.features],
  );
  const byIndex = useMemo(() => new Map(scene.map((f) => [f.index, f])), [scene]);

  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const frame = useRef(0);

  useEffect(() => {
    if (!view || typeof document === 'undefined') {
      baseRef.current = null;
      return;
    }
    const layer = document.createElement('canvas');
    layer.width = Math.round(width * ratio);
    layer.height = Math.round(height * ratio);
    const context = layer.getContext('2d');
    if (!context) {
      releaseCanvas(layer);
      baseRef.current = null;
      return;
    }
    context.scale(ratio, ratio);
    paint(context, 'fillStyle', palette.surface, FALLBACK.surface);
    context.fillRect(0, 0, width, height);

    const grid = graticule(view);
    context.lineWidth = 1;
    paint(context, 'strokeStyle', palette.grid, FALLBACK.grid);
    context.beginPath();
    for (const { x } of grid.meridians) {
      context.moveTo(x, 0);
      context.lineTo(x, height);
    }
    for (const { y } of grid.parallels) {
      context.moveTo(0, y);
      context.lineTo(width, y);
    }
    context.stroke();
    paint(context, 'fillStyle', palette.label, FALLBACK.label);
    context.font = '11px system-ui, sans-serif';
    context.textBaseline = 'bottom';
    for (const { x, label } of grid.meridians) context.fillText(label, x + 3, height - 3);
    for (const { y, label } of grid.parallels) context.fillText(label, 3, y - 2);

    for (const feature of scene) drawFeature(context, feature, palette, false);
    baseRef.current = layer;
    return () => {
      releaseCanvas(layer);
      if (baseRef.current === layer) baseRef.current = null;
    };
  }, [view, scene, width, height, ratio, palette]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const base = baseRef.current;
    if (!canvas || !base || base.width === 0 || base.height === 0) return;
    canvas.width = base.width;
    canvas.height = base.height;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.drawImage(base, 0, 0);
    const feature = active === null ? undefined : byIndex.get(active);
    if (feature) {
      context.scale(ratio, ratio);
      drawFeature(context, feature, palette, true);
    }
  }, [view, scene, width, height, active, byIndex, ratio, palette]);

  const hasView = view !== null;
  useEffect(() => {
    const canvas = canvasRef.current;
    return () => releaseCanvas(canvas);
  }, [hasView]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function locate(event: PointerEvent<HTMLCanvasElement>): number | null {
    const rect = event.currentTarget.getBoundingClientRect();
    return hitTest(scene, event.clientX - rect.left, event.clientY - rect.top, TOLERANCE_PX);
  }

  return (
    <div ref={setBox} className="w-full">
      {view ? (
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={s.mapAlt(parsed.features.length)}
          className="block w-full cursor-crosshair touch-manipulation rounded-md border border-line"
          style={{ height }}
          onPointerMove={(event) => {
            if (event.pointerType !== 'mouse') return;
            const x = event.clientX;
            const y = event.clientY;
            const target = event.currentTarget;
            cancelAnimationFrame(frame.current);
            frame.current = requestAnimationFrame(() => {
              const rect = target.getBoundingClientRect();
              onHover(hitTest(scene, x - rect.left, y - rect.top, TOLERANCE_PX));
            });
          }}
          onPointerLeave={() => {
            cancelAnimationFrame(frame.current);
            onHover(null);
          }}
          onPointerUp={(event) => onSelect(locate(event))}
        />
      ) : parsed.bbox ? null : (
        <p className="py-10 text-center text-sm text-ink-faint">{s.nothingToDraw}</p>
      )}
    </div>
  );
}
