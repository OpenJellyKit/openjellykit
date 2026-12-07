'use client';

import { useState } from 'react';
import { decodeBitmap } from '@/engines/image-canvas';
import { code } from '@/lib/strings';
import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { fields, type Options } from './options';
import {
  canvasSizeForCount,
  confusablePairs,
  describe,
  GAP,
  mappingText,
  paneSize,
  parsePaletteWith,
  simulateImage,
  simulatePalette,
  SWATCH,
  tryParseHexPalette,
  type ColorParser,
  type Simulated,
} from './palette';
import { s } from './strings';

/**
 * The picture's pixels at the size it is shown, read once per picture: a slider drag then
 * simulates a copy of them instead of drawing the photo and reading it back on every frame.
 */
const originals = new WeakMap<ImageBitmap, ImageData>();

function sourcePixels(
  context: CanvasRenderingContext2D,
  source: ImageBitmap,
  x: number,
  pane: { width: number; height: number },
): ImageData {
  const cached = originals.get(source);
  if (cached && cached.width === pane.width && cached.height === pane.height) {
    return new ImageData(new Uint8ClampedArray(cached.data), pane.width, pane.height);
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, x, 0, pane.width, pane.height);
  const pixels = context.getImageData(x, 0, pane.width, pane.height);
  originals.set(source, new ImageData(new Uint8ClampedArray(pixels.data), pane.width, pane.height));
  return pixels;
}

let fullCssParser: ColorParser | null = null;
let loadingCssParser: Promise<ColorParser> | null = null;

function loadCssParser(): Promise<ColorParser> {
  if (fullCssParser) return Promise.resolve(fullCssParser);
  if (!loadingCssParser) {
    loadingCssParser = import('@/engines/css-color')
      .then((mod) => {
        fullCssParser = mod.parseCssColor;
        return mod.parseCssColor;
      })
      .finally(() => {
        loadingCssParser = null;
      });
  }
  return loadingCssParser;
}

type PaletteOutcome =
  | { status: 'ok'; value: Simulated[] }
  | { status: 'error'; error: unknown }
  | { status: 'needs-css' };

type PaletteCache = {
  palette: string;
  kind: Options['kind'];
  severity: number;
  hasCss: boolean;
  outcome: PaletteOutcome;
};

let lastPalette: PaletteCache | null = null;

function evaluatePalette(values: Options): PaletteOutcome {
  const hasCss = fullCssParser !== null;
  if (
    lastPalette &&
    lastPalette.palette === values.palette &&
    lastPalette.kind === values.kind &&
    lastPalette.severity === values.severity &&
    lastPalette.hasCss === hasCss
  ) {
    return lastPalette.outcome;
  }
  let outcome: PaletteOutcome;
  try {
    const hex = tryParseHexPalette(values.palette);
    if (hex) {
      outcome = { status: 'ok', value: simulatePalette(hex, values.kind, values.severity) };
    } else if (fullCssParser) {
      const colors = parsePaletteWith(values.palette, fullCssParser);
      outcome = { status: 'ok', value: simulatePalette(colors, values.kind, values.severity) };
    } else {
      outcome = { status: 'needs-css' };
    }
  } catch (error) {
    outcome = { status: 'error', error };
  }
  lastPalette = {
    palette: values.palette,
    kind: values.kind,
    severity: values.severity,
    hasCss,
    outcome,
  };
  return outcome;
}

function safePalette(values: Options): Simulated[] | null {
  const outcome = evaluatePalette(values);
  return outcome.status === 'ok' ? outcome.value : null;
}

export default function ColorBlindnessSimulator() {
  const [, setCssReady] = useState(() => fullCssParser !== null);

  return (
    <VisualShell
      fields={fields}
      source={{ decode: decodeBitmap, required: false, title: s.chooseImage, hint: s.imageHint }}
      canvas={{
        size: (values, source) => {
          const outcome = source ? null : evaluatePalette(values);
          return canvasSizeForCount(
            values,
            source,
            outcome?.status === 'ok' ? outcome.value.length : 1,
          );
        },
        filename: (values) => code`simulated-${values.kind}`,
        formats: ['png', 'jpeg'],
        alt: (values) => describe(values),
        readsPixels: true,
        draw: async (context, values, { source, signal }) => {
          const side = values.layout === 'side';
          if (source) {
            const pane = paneSize(source);
            const x = side ? pane.width + GAP : 0;
            if (side) {
              context.imageSmoothingEnabled = true;
              context.imageSmoothingQuality = 'high';
              context.drawImage(source, 0, 0, pane.width, pane.height);
            }
            const pixels = sourcePixels(context, source, x, pane);
            simulateImage(pixels.data, values);
            context.putImageData(pixels, x, 0);
            return;
          }
          let outcome = evaluatePalette(values);
          if (outcome.status === 'needs-css') {
            await loadCssParser();
            if (signal?.aborted) return;
            setCssReady(true);
            outcome = evaluatePalette(values);
          }
          if (outcome.status === 'error') throw outcome.error;
          if (outcome.status !== 'ok') return;
          const palette = outcome.value;
          palette.forEach((entry, index) => {
            const y = index * SWATCH.height;
            if (side) {
              context.fillStyle = entry.original;
              context.fillRect(0, y, SWATCH.width, SWATCH.height);
            }
            context.fillStyle = entry.simulated;
            context.fillRect(side ? SWATCH.width + GAP : 0, y, SWATCH.width, SWATCH.height);
          });
        },
      }}
      code={(values) => {
        const palette = safePalette(values);
        return palette
          ? [{ label: s.asSeen, text: mappingText(palette), filename: 'palette-simulated.txt' }]
          : [];
      }}
      footer={(values) => {
        const palette = safePalette(values);
        if (!palette || palette.length < 2) return null;
        const pairs = confusablePairs(palette);
        return pairs.length ? (
          <Notice tone="warn">
            {s.confusable(pairs.map(([a, b]) => s.pair(a, b)).join(', '))}
          </Notice>
        ) : (
          <Notice tone="ok">{s.noConfusion}</Notice>
        );
      }}
    />
  );
}
