'use client';

import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { convertEndings, countEndings, describeEndings } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function LineEndingConverter() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      // An unreadable file gets no summary; converting it reports why.
      describe={async (file) => describeEndings(countEndings(await readBytes(file), file.name))}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        const bytes = await readBytes(file);
        signal.throwIfAborted();
        progress(null, s.converting);
        return {
          name: file.name,
          blob: bytesToBlob(convertEndings(bytes, file.name, options), file.type),
        };
      }}
    />
  );
}
