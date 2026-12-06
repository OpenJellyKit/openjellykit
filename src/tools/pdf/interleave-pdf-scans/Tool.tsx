'use client';

import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { countPages, interleaveScans } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function InterleavePdfScans() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      describe={async (file) =>
        s.pageCount(await countPages({ name: file.name, data: await readBytes(file) }))
      }
      combine={async (files, options, { signal, progress }) => {
        const inputs = [];
        for (const file of files) {
          signal.throwIfAborted();
          inputs.push({ name: file.name, data: await readBytes(file) });
        }
        const output = await interleaveScans(inputs, options, {
          signal,
          onStep: (name) => progress(null, s.reading(name)),
        });
        progress(null, s.weaving);
        return { name: output.name, blob: bytesToBlob(output.data, 'application/pdf') };
      }}
    />
  );
}
