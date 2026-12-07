'use client';

import { oneAtATime } from '@/engines/image-canvas';
import type { Block } from '@/engines/pdf-compose';
import { bytesToBlob, readBytes } from '@/lib/files';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { ComposeWorkerApi } from './compose.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<ComposeWorkerApi>(
  () => new Worker(new URL('./compose.worker.ts', import.meta.url), { type: 'module' }),
);

function collectImageBuffers(blocks: readonly Block[], out: Set<ArrayBuffer>): void {
  for (const block of blocks) {
    if (block.type === 'image') {
      if (block.data.buffer instanceof ArrayBuffer) out.add(block.data.buffer);
    } else if (block.type === 'quote') {
      collectImageBuffers(block.blocks, out);
    } else if (block.type === 'list') {
      for (const item of block.items) collectImageBuffers(item.blocks, out);
    }
  }
}

// The shell describes every dropped file at once; one at a time keeps memory flat.
const describe = oneAtATime(async (file: File) => {
  const { describeDocx, inspectDocx } = await import('./logic');
  return describeDocx(await inspectDocx(await readBytes(file), file.name));
});

export default function DocxToPdf() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.convertToPdf}
      dropTitle={s.dropDocuments}
      dropHint={s.dropHint}
      zipName="documents.zip"
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        const { docxBlocks, pdfName, setupFor } = await import('./logic');
        // Reading Word needs the page's DOM; laying out and writing the PDF run in a worker.
        const { blocks, title } = await docxBlocks(await readBytes(file), file.name, signal);
        const buffers = new Set<ArrayBuffer>();
        collectImageBuffers(blocks, buffers);
        progress(0, s.layingOut);
        const result = await worker.run(
          (api) =>
            api.compose(
              transfer(blocks, [...buffers]),
              setupFor(options, title),
              undefined,
              workerCallback((fraction: number) => progress(fraction, s.layingOut)),
            ),
          signal,
        );
        return { name: pdfName(file.name), blob: bytesToBlob(result.bytes, 'application/pdf') };
      }}
    />
  );
}
