'use client';

import { readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { convertDocx } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function DocxToMarkdown() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName={s.zipName}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        const bytes = await readBytes(file);
        signal.throwIfAborted();
        return convertDocx(bytes, file.name, options, signal, progress);
      }}
    />
  );
}
