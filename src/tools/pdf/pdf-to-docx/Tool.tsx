'use client';

import { baseName, readBytes, type OutputFile } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { fields } from './options';
import { s } from './strings';

const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export default function PdfToDocx() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName="pdf-word.zip"
      dropTitle={s.dropTitle}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.loadingEngine);
        const [{ buildDocument, docxFileName, notesFileName, notesText, writeDocx }, { readPdf }] =
          await Promise.all([import('./logic'), import('./reader')]);
        signal.throwIfAborted();
        const read = await readPdf(await readBytes(file), {
          signal,
          images: options.images,
          onPage: (done, total) => progress(done / total, s.pageOf(done + 1, total)),
        });
        progress(null, s.writing);
        const model = buildDocument(read.pages, options);
        const bytes = await writeDocx(model, read.images, read.title ?? baseName(file.name));
        signal.throwIfAborted();
        const outputs: OutputFile[] = [
          {
            name: docxFileName(file.name),
            blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: DOCX_TYPE }),
          },
        ];
        const notes = notesText(model, read.skippedImages);
        if (notes !== null) {
          outputs.push({
            name: notesFileName(file.name),
            blob: new Blob([notes], { type: 'text/plain;charset=utf-8' }),
          });
        }
        return outputs;
      }}
    />
  );
}
