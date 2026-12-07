'use client';

import { InspectorShell } from '@/shells';
import { fields } from './options';
import { s } from './strings';

async function sliceBytes(file: Blob, start: number, end: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}

export default function FileInspector() {
  return (
    <InspectorShell
      fields={fields}
      source="file"
      file={{ title: s.dropTitle, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ file }, options, { signal }) => {
        if (!file) return { sections: [] };
        const [{ throwIfAborted }, { HEAD_BYTES, TAIL_BYTES, inspectFile }] = await Promise.all([
          import('@/lib/errors'),
          import('./logic'),
        ]);
        // Only the two ends are read, so a file of any size is inspected in moments.
        const head = await sliceBytes(file, 0, HEAD_BYTES);
        const tail =
          file.size <= HEAD_BYTES
            ? head
            : await sliceBytes(file, file.size - TAIL_BYTES, file.size);
        throwIfAborted(signal);
        return inspectFile(
          {
            name: file.name,
            size: file.size,
            lastModified: file.lastModified,
            browserType: file.type,
          },
          head,
          tail,
          options,
        );
      }}
    />
  );
}
