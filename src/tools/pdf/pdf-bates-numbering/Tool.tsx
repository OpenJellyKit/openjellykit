'use client';

import { canvasTextRasterizer } from '@/engines/pdf-stamp';
import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { batesNumber, countPages } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PdfBatesNumbering() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      actionLabel={s.action}
      zipName={s.zipName}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      describe={async (file) => s.pageCount(await countPages(await readBytes(file), file.name))}
      combine={async (files, options, { signal, progress }) => {
        const inputs = [];
        for (const file of files) {
          signal.throwIfAborted();
          inputs.push({ name: file.name, data: await readBytes(file) });
        }
        const outputs = await batesNumber(inputs, options, {
          rasterize: canvasTextRasterizer(),
          signal,
          onStep: (step, name) =>
            progress(null, step === 'reading' ? s.reading(name) : s.stamping(name)),
        });
        return outputs.map((output) => ({
          name: output.name,
          blob: bytesToBlob(output.data, 'application/pdf'),
        }));
      }}
    />
  );
}
