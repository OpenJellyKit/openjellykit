'use client';

import type { Deficiency } from '@/engines/color-vision';
import { decodeBitmap, releaseCanvas, renderToCanvas } from '@/engines/image-canvas';
import { context2d } from '@/lib/files';
import { code } from '@/lib/strings';
import { createWorkerClient, transfer } from '@/lib/worker';
import { VisualShell } from '@/shells';
import { describe, layout, LABEL_HEIGHT, viewLabel, type View } from './logic';
import { fields } from './options';
import type { SimulateWorkerApi } from './simulate.worker';
import { s } from './strings';

const worker = createWorkerClient<SimulateWorkerApi>(
  () => new Worker(new URL('./simulate.worker.ts', import.meta.url), { type: 'module' }),
);

// The shell starts a new paint whenever a control moves; the one before it is stopped.
let running: AbortController | null = null;

const FALLBACK = { width: 960, height: 640 };

export default function ImageColorBlindnessPreview() {
  return (
    <VisualShell
      fields={fields}
      source={{ decode: decodeBitmap, title: s.chooseImage, hint: s.imageHint }}
      canvas={{
        size: (values, source) => (source ? layout(source, values) : FALLBACK),
        filename: 'color-blindness-preview',
        formats: ['png', 'jpeg'],
        alt: (values) => describe(values),
        draw: async (context, values, { source }) => {
          if (!source) return;
          running?.abort();
          const controller = new AbortController();
          running = controller;
          const plan = layout(source, values);
          const { pane } = plan;

          const scaled = renderToCanvas(source, { ...pane, fit: 'stretch' });
          let base: ImageData;
          try {
            base = context2d(scaled).getImageData(0, 0, pane.width, pane.height);
          } finally {
            releaseCanvas(scaled);
          }
          const kinds = plan.cells
            .map((cell) => cell.view)
            .filter((view): view is Deficiency => view !== 'original');
          const pixels = base.data.slice();
          const views = await worker.run(
            (api) => api.simulate(transfer(pixels, [pixels.buffer]), kinds, values.severity),
            controller.signal,
          );
          if (controller.signal.aborted) return;

          // A white sheet with dark labels, so the downloaded image reads the same in any viewer.
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, plan.width, plan.height);
          const simulated = new Map<View, Uint8ClampedArray>();
          kinds.forEach((kind, index) => {
            const view = views[index];
            if (view) simulated.set(kind, view);
          });
          context.font = code`600 20px system-ui, -apple-system, "Segoe UI", sans-serif`;
          context.textBaseline = 'middle';
          for (const cell of plan.cells) {
            const data = simulated.get(cell.view);
            if (data) {
              context.putImageData(
                new ImageData(new Uint8ClampedArray(data), pane.width, pane.height),
                cell.x,
                cell.y,
              );
            } else {
              context.putImageData(base, cell.x, cell.y);
            }
            if (values.labels) {
              context.fillStyle = '#1f2328';
              context.fillText(
                viewLabel(cell.view, values.severity),
                cell.x + 2,
                cell.labelY + LABEL_HEIGHT / 2,
                pane.width - 4,
              );
            }
          }
          if (running === controller) running = null;
        },
      }}
    />
  );
}
