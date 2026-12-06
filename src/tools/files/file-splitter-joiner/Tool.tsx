'use client';

import type { OutputFile } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { joinParts, splitFile } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function FileSplitterJoiner() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      actionLabel={s.action}
      zipName="parts.zip"
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      combine={async (files, options, { signal, progress }) => {
        const hooks = { signal, progress };
        if (options.mode === 'join') return joinParts(files, hooks);
        const outputs: OutputFile[] = [];
        for (const file of files) outputs.push(...(await splitFile(file, options, hooks)));
        return outputs;
      }}
    />
  );
}
