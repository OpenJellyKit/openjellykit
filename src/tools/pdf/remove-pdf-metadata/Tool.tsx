'use client';

import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { findMetadata, removeMetadata, summarize } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RemovePdfMetadata() {
  return (
    <FileConverterShell
      fields={fields}
      autoRun
      actionLabel={s.action}
      zipName={s.zipName}
      dropTitle={s.dropTitle}
      describe={async (file) => summarize(await findMetadata(await readBytes(file)))}
      convert={async (file, _options, { signal, progress }) => {
        progress(null, s.reading);
        const data = await readBytes(file);
        signal.throwIfAborted();
        progress(null, s.cleaning);
        const output = await removeMetadata(data, file.name, { signal });
        return { name: output.name, blob: bytesToBlob(output.data, 'application/pdf') };
      }}
    />
  );
}
