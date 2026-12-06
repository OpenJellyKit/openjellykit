'use client';

import { encodeCanvas, maxCanvasPixels, oneAtATime, releaseCanvas } from '@/engines/image-canvas';
import { context2d, createCanvas, readBytes, type OutputFile } from '@/lib/files';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import { ToolError } from '@/lib/errors';
import { fields } from './options';
import type { DecodedPage, PageFailure, PagesWorkerApi } from './pages.worker';
import { s } from './strings';

const worker = createWorkerClient<PagesWorkerApi>(
  () => new Worker(new URL('./pages.worker.ts', import.meta.url), { type: 'module' }),
);

/**
 * The TIFF reader (logic.ts, about 5 KB gzip with its decoders) is needed only once a file is
 * given, so it loads then instead of with the page. The worker has its own copy.
 */
const loadLogic = () => import('./logic');

/** The largest page this browser can draw and encode: smaller on iPhones and iPads. */
function pageLimit(maxPagePixels: number): number {
  return Math.min(maxPagePixels, maxCanvasPixels());
}

const describe = oneAtATime(async (file: File): Promise<string | undefined> => {
  try {
    const { MAX_PAGE_PIXELS, readTiff, summarize } = await loadLogic();
    return summarize(readTiff(await readBytes(file)), pageLimit(MAX_PAGE_PIXELS));
  } catch {
    // Converting says what is wrong with the file, in full.
    return undefined;
  }
});

async function encodePage(
  page: DecodedPage,
  type: 'image/png' | 'image/jpeg',
  quality: number,
): Promise<Blob> {
  const canvas = createCanvas(page.width, page.height);
  try {
    context2d(canvas).putImageData(new ImageData(page.rgba, page.width, page.height), 0, 0);
    return await encodeCanvas(canvas, { type, quality });
  } finally {
    releaseCanvas(canvas);
  }
}

export default function TiffToPng() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName="tiff-pages.zip"
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        const [{ failureNote, MAX_PAGE_PIXELS, pageName, planPages, readTiff }, bytes] =
          await Promise.all([loadLogic(), readBytes(file)]);
        signal.throwIfAborted();
        const tiff = readTiff(bytes);
        const { convertible } = planPages(tiff, pageLimit(MAX_PAGE_PIXELS));
        const jpeg = options.format === 'jpeg';
        const total = convertible.length;
        const outputs: OutputFile[] = [];
        const failures: string[] = [];
        let done = 0;
        progress(0, s.pageOf(1, total));
        await worker.run(
          (api) =>
            api.convertPages(
              transfer(bytes, [bytes.buffer]),
              convertible.map((page) => page.number),
              jpeg,
              workerCallback(async (page: DecodedPage | PageFailure) => {
                if ('reason' in page) failures.push(page.reason);
                else {
                  outputs.push({
                    name: pageName(file.name, page.number, tiff.pages.length, jpeg ? 'jpg' : 'png'),
                    blob: await encodePage(
                      page,
                      jpeg ? 'image/jpeg' : 'image/png',
                      options.quality,
                    ),
                  });
                }
                done += 1;
                progress(done / total, s.pageOf(Math.min(done + 1, total), total));
              }),
            ),
          signal,
        );
        const [firstFailure] = failures;
        if (firstFailure !== undefined) {
          if (outputs.length === 0) throw new ToolError(firstFailure);
          const note = failureNote(file.name, failures);
          outputs.push({ name: note.name, blob: new Blob([note.text], { type: 'text/plain' }) });
        }
        return outputs;
      }}
    />
  );
}
