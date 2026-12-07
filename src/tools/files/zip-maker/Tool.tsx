'use client';

import { FileConverterShell } from '@/shells';
import { archiveFileName, createZipFromFiles } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ZipMaker() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      actionLabel={s.createZip}
      dropTitle={s.dropTheFilesToZip}
      combine={async (files, options, { signal, progress }) => {
        const blob = await createZipFromFiles(files, options.level, {
          signal,
          onProgress: progress,
        });
        return { name: archiveFileName(options.name), blob };
      }}
    />
  );
}
