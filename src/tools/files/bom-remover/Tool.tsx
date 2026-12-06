'use client';

import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { applyMark, describeMark } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function BomRemover() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      describe={async (file) => describeMark(new Uint8Array(await file.slice(0, 4).arrayBuffer()))}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        const bytes = await readBytes(file);
        signal.throwIfAborted();
        return {
          name: file.name,
          blob: bytesToBlob(applyMark(bytes, file.name, options), file.type),
        };
      }}
    />
  );
}
