'use client';

import { oneAtATime, sniffBlob } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { bytesToBlob, readBytes } from '@/lib/files';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { CombineInput } from './build';
import type { CombineWorkerApi } from './combine.worker';
import { checkImagePixels, classifyFile, combinedName, uprightSize } from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<CombineWorkerApi>(
  () => new Worker(new URL('./combine.worker.ts', import.meta.url), { type: 'module' }),
);
// The list's page counts run in a worker of their own, so cancelling a run leaves them be.
const counter = createWorkerClient<CombineWorkerApi>(
  () => new Worker(new URL('./combine.worker.ts', import.meta.url), { type: 'module' }),
);

const FORMAT_NAMES = { jpeg: s.jpeg, png: s.png, webp: s.webp } as const;
const HEAD_BYTES = 64 * 1024;

async function head(file: Blob): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
}

const describe = oneAtATime(async (file: File): Promise<string | undefined> => {
  const kind = classifyFile(await head(file), file.name);
  if (kind.kind === 'pdf') {
    return s.pdfInfo(await counter.run((api) => api.countPages(file, file.name)));
  }
  // A JPEG's size can sit behind a long EXIF block, so look further than the head.
  const sniffed = kind.size ?? (await sniffBlob(file));
  if (!sniffed?.width || !sniffed.height) return FORMAT_NAMES[kind.format];
  return s.imageInfo(FORMAT_NAMES[kind.format], sniffed.width, sniffed.height);
});

export default function CombinePdfAndImages() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      thumbnails
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      describe={describe}
      combine={async (files, options, { signal, progress }) => {
        // Images are made ready here, where the browser's decoders are: JPEG and
        // PNG pass through untouched, WebP is redrawn. pdf-lib then runs in a worker.
        const { imageBlock } = await import('@/engines/pdf-compose');
        const inputs: CombineInput[] = [];
        for (const [index, file] of files.entries()) {
          signal.throwIfAborted();
          progress((index / files.length) * 0.3, s.preparing(file.name));
          const kind = classifyFile(await head(file), file.name);
          if (kind.kind === 'pdf') {
            inputs.push({ kind: 'pdf', name: file.name, data: file });
            continue;
          }
          if (kind.size) checkImagePixels(file.name, kind.size);
          let block;
          try {
            block = await imageBlock(await readBytes(file), { signal });
          } catch (cause) {
            if (signal.aborted) throw cause;
            throw new ToolError(s.imageUnreadable(file.name), {
              detail: cause instanceof ToolError ? cause.message : undefined,
              cause,
            });
          }
          const orientation = block.format === 'jpeg' ? (block.orientation ?? 1) : 1;
          checkImagePixels(
            file.name,
            uprightSize({ width: block.pixelWidth, height: block.pixelHeight }, orientation),
          );
          inputs.push({ kind: 'image', name: file.name, block });
        }
        progress(0.3, s.writing);
        const buffers = new Set<ArrayBuffer>();
        for (const entry of inputs) {
          if (entry.kind === 'image' && entry.block.data.buffer instanceof ArrayBuffer) {
            buffers.add(entry.block.data.buffer);
          }
        }
        const bytes = await worker.run(
          (api) =>
            api.combine(
              transfer(inputs, [...buffers]),
              options,
              workerCallback((fraction: number) => progress(0.3 + fraction * 0.7, s.writing)),
            ),
          signal,
        );
        return {
          name: combinedName(files[0]?.name),
          blob: bytesToBlob(bytes, 'application/pdf'),
        };
      }}
    />
  );
}
