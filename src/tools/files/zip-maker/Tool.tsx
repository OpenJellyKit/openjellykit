'use client';

import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { archiveFileName, createZip } from './logic';
import { s } from './strings';
import { fields } from './options';

export default function ZipMaker() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      actionLabel={s.createZip}
      dropTitle={s.dropTheFilesToZip}
      combine={async (files, options, { signal, progress }) => {
        const entries = [];
        for (const [index, file] of files.entries()) {
          signal.throwIfAborted();
          progress(index / (files.length + 1), s.reading(file.name));
          entries.push({ name: file.name, data: await readBytes(file) });
        }
        progress(files.length / (files.length + 1), s.compressing);
        const zip = await createZip(entries, options.level, signal);
        return { name: archiveFileName(options.name), blob: bytesToBlob(zip, 'application/zip') };
      }}
    />
  );
}
