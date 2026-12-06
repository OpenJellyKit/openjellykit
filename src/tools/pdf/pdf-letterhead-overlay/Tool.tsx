'use client';

import { ToolError } from '@/lib/errors';
import { bytesToBlob, readBytes } from '@/lib/files';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { LetterheadReply, LetterheadWorkerApi } from './letterhead.worker';
import { outputName } from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<LetterheadWorkerApi>(
  () => new Worker(new URL('./letterhead.worker.ts', import.meta.url), { type: 'module' }),
);

export default function PdfLetterheadOverlay() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      combine={async (files, options, { signal, progress }) => {
        const [first, second] = files;
        if (files.length !== 2 || !first || !second) {
          throw new ToolError(s.needTwo, { detail: s.needTwoDetail(files.length) });
        }
        progress(null, s.reading);
        const document = { name: first.name, data: await readBytes(first) };
        const letterhead = { name: second.name, data: await readBytes(second) };
        signal.throwIfAborted();
        const reply = await worker.run<LetterheadReply>(
          (api) =>
            api.apply(
              transfer(document, [document.data.buffer]),
              transfer(letterhead, [letterhead.data.buffer]),
              options,
              workerCallback((done: number, total: number) =>
                progress(done / total, s.pageOf(done, total)),
              ),
            ),
          signal,
        );
        if (!reply.ok) {
          if (reply.error.expected) {
            throw new ToolError(reply.error.message, { detail: reply.error.detail });
          }
          throw new Error(reply.error.detail ?? reply.error.message);
        }
        return { name: outputName(first.name), blob: bytesToBlob(reply.bytes, 'application/pdf') };
      }}
    />
  );
}
