'use client';

import { decodeBitmap } from '@/engines/image-canvas';
import { code } from '@/lib/strings';
import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import {
  canvasSize,
  confusablePairs,
  describe,
  GAP,
  mappingText,
  paneSize,
  parsePalette,
  simulateImage,
  simulatePalette,
  SWATCH,
  type Simulated,
} from './logic';
import { fields, type Options } from './options';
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
  context.drawImage(source, x, 0, pane.width, pane.height);
  const pixels = context.getImageData(x, 0, pane.width, pane.height);
  originals.set(source, new ImageData(new Uint8ClampedArray(pixels.data), pane.width, pane.height));
  return pixels;
}

function safePalette(values: Options): Simulated[] | null {
  try {
    return simulatePalette(parsePalette(values.palette), values.kind, values.severity);
  } catch {
    return null;
  }
}

export default function ColorBlindnessSimulator() {
  return (
    <VisualShell
      fields={fields}
      source={{ decode: decodeBitmap, required: false, title: s.chooseImage, hint: s.imageHint }}
      canvas={{
        size: (values, source) => canvasSize(values, source),
        filename: (values) => code`simulated-${values.kind}`,
        formats: ['png', 'jpeg'],
        alt: (values) => describe(values),
        readsPixels: true,
        draw: (context, values, { source }) => {
          const side = values.layout === 'side';
          if (source) {
            const pane = paneSize(source);
            const x = side ? pane.width + GAP : 0;
            if (side) context.drawImage(source, 0, 0, pane.width, pane.height);
            const pixels = sourcePixels(context, source, x, pane);
            simulateImage(pixels.data, values);
            context.putImageData(pixels, x, 0);
            return;
          }
          const palette = simulatePalette(
            parsePalette(values.palette),
            values.kind,
            values.severity,
          );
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
