'use client';

import { readGif } from '@/engines/gif-decode';
import { encodeCanvas, oneAtATime, releaseCanvas } from '@/engines/image-canvas';
import { context2d, createCanvas, readBytes, type OutputFile } from '@/lib/files';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { DecodedFrame, FramesWorkerApi } from './frames.worker';
import {
  checkWork,
  csvName,
  frameName,
  MAX_FRAMES,
  pickRange,
  summarize,
  timingCsv,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<FramesWorkerApi>(
  () => new Worker(new URL('./frames.worker.ts', import.meta.url), { type: 'module' }),
);

const describe = oneAtATime(async (file: File): Promise<string | undefined> => {
  try {
    return summarize(readGif(await readBytes(file), { maxFrames: MAX_FRAMES }));
  } catch {
    // The conversion says what is wrong with the file, in full.
    return undefined;
  }
});

async function toPng(frame: DecodedFrame): Promise<Blob> {
  const canvas = createCanvas(frame.width, frame.height);
  try {
    const pixels = new ImageData(
      frame.rgba as Uint8ClampedArray<ArrayBuffer>,
      frame.width,
      frame.height,
    );
    context2d(canvas).putImageData(pixels, 0, 0);
    return await encodeCanvas(canvas, { type: 'image/png' });
  } finally {
    releaseCanvas(canvas);
  }
}

export default function GifFrameExtractor() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      zipName="gif-frames.zip"
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        const bytes = await readBytes(file);
        const gif = readGif(bytes, { maxFrames: MAX_FRAMES });
        const range = pickRange(options, gif.frames.length);
        const raw = options.picture === 'raw';
        checkWork(gif, range, raw);
        const total = range.to - range.from + 1;
        const outputs: OutputFile[] = [];
        await worker.run(
          (api) =>
            api.extract(
              transfer(bytes, [bytes.buffer as ArrayBuffer]),
              range,
              raw,
              workerCallback(async (frame: DecodedFrame) => {
                const delayMs = gif.frames[frame.index]?.delayMs ?? 0;
                const done = frame.index - range.from + 1;
                progress(done / total, s.frameOf(done, total));
                // A frame with no pixels of its own (some GIFs use one as a pause) has no image.
                if (frame.width === 0 || frame.height === 0) return;
                outputs.push({
                  name: frameName(file.name, frame.index, gif.frames.length, delayMs),
                  blob: await toPng(frame),
                });
              }),
            ),
          signal,
        );
        if (options.timing) {
          outputs.push({
            name: csvName(file.name),
            blob: new Blob([timingCsv(gif, range)], { type: 'text/csv' }),
          });
        }
        return outputs;
      }}
    />
  );
}
