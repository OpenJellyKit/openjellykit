'use client';

import type { Pixels } from '@/engines/image-filters';
import { abortError, ToolError } from '@/lib/errors';
import { bytesToBlob, canvasToBlob, readBytes, releaseCanvas } from '@/lib/files';
import { openPdf } from '@/lib/vendor/pdfjs';
import { createWorkerClient, transfer } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import {
  checkPageCount,
  JPEG_QUALITY,
  outputName,
  LID,
  placePage,
  renderSize,
  scanSettings,
  seedFor,
  startScanPdf,
} from './logic';
import { fields } from './options';
import type { ScanWorkerApi } from './scan.worker';
import { s } from './strings';

const worker = createWorkerClient<ScanWorkerApi>(
  () => new Worker(new URL('./scan.worker.ts', import.meta.url), { type: 'module' }),
);

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    releaseCanvas(canvas);
    throw new ToolError(s.noCanvas);
  }
  return { canvas, context };
}

export default function PdfScanEffect() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.action}
      zipName="scanned-pdfs.zip"
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.loadingEngine);
        // pdf.js and its worker are fetched here, on first use.
        const pdf = await openPdf(await readBytes(file));
        try {
          checkPageCount(pdf.numPages);
          const settings = scanSettings(options);
          const seed = seedFor(file.name, file.size);
          const output = await startScanPdf();
          for (let number = 1; number <= pdf.numPages; number += 1) {
            signal.throwIfAborted();
            progress((number - 1) / pdf.numPages, s.pageOf(number, pdf.numPages));
            const page = await pdf.getPage(number);
            let flatCanvas: HTMLCanvasElement | null = null;
            let glassCanvas: HTMLCanvasElement | null = null;
            try {
              // The viewport includes the page's rotation, so the size is what a reader shows.
              const base = page.getViewport({ scale: 1 });
              const size = renderSize(base.width, base.height, settings.dpi);

              const flat = canvasOf(size.width, size.height);
              flatCanvas = flat.canvas;
              flat.context.fillStyle = '#ffffff';
              flat.context.fillRect(0, 0, size.width, size.height);
              signal.throwIfAborted();
              const task = page.render({
                canvas: flat.canvas,
                canvasContext: flat.context,
                viewport: page.getViewport({ scale: size.scale }),
              });
              const stop = () => task.cancel();
              signal.addEventListener('abort', stop, { once: true });
              try {
                await task.promise;
              } catch (error) {
                if (signal.aborted) throw abortError();
                throw error;
              } finally {
                signal.removeEventListener('abort', stop);
              }
              signal.throwIfAborted();
              page.cleanup();

              // Lay the page on the glass: a little crooked, with the scanner lid around it.
              const placement = placePage(seed, number, settings, size.width);
              const glass = canvasOf(size.width, size.height);
              glassCanvas = glass.canvas;
              glass.context.fillStyle = LID;
              glass.context.fillRect(0, 0, size.width, size.height);
              glass.context.imageSmoothingEnabled = true;
              glass.context.imageSmoothingQuality = 'high';
              glass.context.translate(
                size.width / 2 + placement.dx,
                size.height / 2 + placement.dy,
              );
              glass.context.rotate((placement.angle * Math.PI) / 180);
              glass.context.drawImage(flat.canvas, -size.width / 2, -size.height / 2);
              glass.context.setTransform(1, 0, 0, 1, 0, 0);
              releaseCanvas(flatCanvas);
              flatCanvas = null;

              const image = glass.context.getImageData(0, 0, size.width, size.height);
              const pixels: Pixels = { data: image.data, width: size.width, height: size.height };
              const done = await worker.run<Pixels>(
                (api) =>
                  api.roughen(
                    transfer(pixels, [pixels.data.buffer]),
                    settings,
                    placement,
                    seed + number,
                  ),
                signal,
              );
              glass.context.putImageData(
                new ImageData(done.data as Uint8ClampedArray<ArrayBuffer>, size.width, size.height),
                0,
                0,
              );
              const jpeg = await canvasToBlob(glass.canvas, 'image/jpeg', JPEG_QUALITY);
              releaseCanvas(glassCanvas);
              glassCanvas = null;
              await output.addPage(
                new Uint8Array(await jpeg.arrayBuffer()),
                base.width,
                base.height,
              );
            } finally {
              releaseCanvas(flatCanvas);
              releaseCanvas(glassCanvas);
              page.cleanup();
            }
          }
          signal.throwIfAborted();
          progress(1, s.saving);
          return {
            name: outputName(file.name),
            blob: bytesToBlob(await output.save(), 'application/pdf'),
          };
        } finally {
          await pdf.loadingTask.destroy();
        }
      }}
    />
  );
}
