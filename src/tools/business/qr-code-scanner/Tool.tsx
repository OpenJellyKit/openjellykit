'use client';

import { decodeBitmap } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { context2d, releaseCanvas, renderScaled } from '@/lib/files';
import { createWorkerClient, transfer } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import { distinct, scanReadout, scanSizes } from './logic';
import { fields } from './options';
import type { ScanWorkerApi } from './scan.worker';
import { s } from './strings';

const worker = createWorkerClient<ScanWorkerApi>(
  () => new Worker(new URL('./scan.worker.ts', import.meta.url), { type: 'module' }),
);

type Detected = { rawValue: string };
type Detector = { detect: (source: CanvasImageSource) => Promise<Detected[]> };
type DetectorClass = {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats: () => Promise<string[]>;
};

/**
 * The browser's own reader where it has one for QR codes (Chromium on Android
 * and macOS, Safari on iOS 17). Firefox and most desktops have none, so every
 * picture also goes through the bundled decoder when this finds nothing.
 */
async function nativeDetector(): Promise<Detector | null> {
  const Native = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (typeof Native !== 'function') return null;
  try {
    const formats = await Native.getSupportedFormats();
    return formats.includes('qr_code') ? new Native({ formats: ['qr_code'] }) : null;
  } catch {
    return null;
  }
}

async function scan(file: File, signal: AbortSignal): Promise<string[]> {
  const bitmap = await decodeBitmap(file, { signal });
  try {
    const detector = await nativeDetector();
    if (detector) {
      try {
        const found = distinct((await detector.detect(bitmap)).map((code) => code.rawValue));
        if (found.length > 0) return found;
      } catch {
        // A detector that fails on this picture leaves the bundled decoder to try.
      }
    }
    for (const side of scanSizes(bitmap.width, bitmap.height)) {
      signal.throwIfAborted();
      const scale = side / Math.max(bitmap.width, bitmap.height);
      const canvas = renderScaled(bitmap, bitmap.width * scale, bitmap.height * scale, {
        background: '#ffffff',
      });
      let data: Uint8ClampedArray<ArrayBuffer>;
      let width: number;
      let height: number;
      try {
        ({ data, width, height } = context2d(canvas).getImageData(
          0,
          0,
          canvas.width,
          canvas.height,
        ));
      } finally {
        releaseCanvas(canvas);
      }
      const text = await worker.run(
        (api) => api.decodeQrPixels(transfer(data, [data.buffer]), width, height),
        signal,
      );
      if (text) return [text];
    }
    return [];
  } finally {
    bitmap.close();
  }
}

export default function QrCodeScanner() {
  return (
    <InspectorShell
      fields={fields}
      source="file"
      file={{ title: s.dropTitle, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ file }, _options, { signal, progress }) => {
        if (!file) return { sections: [] };
        progress(null, s.reading);
        const texts = await scan(file, signal);
        if (texts.length === 0) throw new ToolError(s.noCode, { detail: s.noCodeDetail });
        return scanReadout(texts);
      }}
    />
  );
}
