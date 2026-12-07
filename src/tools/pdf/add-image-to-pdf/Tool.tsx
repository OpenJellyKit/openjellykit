'use client';

import { FileConverterShell } from '@/shells';
import { fields } from './options';
import { s } from './strings';

export default function AddImageToPdf() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      describe={async (file) => {
        const [{ readBytes }, { countPages, isPdf }] = await Promise.all([
          import('@/lib/files'),
          import('./logic'),
        ]);
        const head = await readBytes(file.slice(0, 1024));
        if (isPdf(head)) return s.pageCount(await countPages(await readBytes(file)));
        const { sniffBlob } = await import('@/engines/image-canvas');
        const sniffed = await sniffBlob(file);
        return sniffed?.width && sniffed.height
          ? s.dimensions(sniffed.width, sniffed.height)
          : undefined;
      }}
      combine={async (files, options, { signal, progress }) => {
        progress(null, s.reading);
        const [
          { describeError, isAbortError, throwIfAborted, ToolError },
          { bytesToBlob, readBytes },
          { checkImageSize, isPdf, placeImage },
        ] = await Promise.all([import('@/lib/errors'), import('@/lib/files'), import('./logic')]);
        // Sorted by their first bytes, not their names: a PDF can arrive with no extension.
        const kinds = await Promise.all(
          files.map(async (file) => ({ file, pdf: isPdf(await readBytes(file.slice(0, 1024))) })),
        );
        const pdfs = kinds.filter((entry) => entry.pdf);
        const images = kinds.filter((entry) => !entry.pdf);
        const [pdfFile] = pdfs;
        const [imageFile] = images;
        if (pdfs.length !== 1 || images.length !== 1 || !pdfFile || !imageFile) {
          throw new ToolError(s.needBoth, { detail: s.needBothDetail });
        }
        checkImageSize(imageFile.file.name, imageFile.file.size);
        const pdf = { file: pdfFile.file, bytes: await readBytes(pdfFile.file) };
        const picture = { file: imageFile.file, bytes: await readBytes(imageFile.file) };
        throwIfAborted(signal);
        progress(null, s.preparingImage);
        // Loaded on first use: decoding pulls in the image and metadata engines. JPEG and
        // PNG pass through untouched; other formats are redrawn as PNG or JPEG by the browser.
        const { imageBlock } = await import('@/engines/pdf-compose');
        let image;
        try {
          image = await imageBlock(picture.bytes, { signal });
        } catch (error) {
          if (isAbortError(error)) throw error;
          throw new ToolError(s.imageUnreadable(picture.file.name), {
            detail: describeError(error).message,
            cause: error,
          });
        }
        throwIfAborted(signal);
        progress(null, s.placing);
        const output = await placeImage(pdf.bytes, image, pdf.file.name, options, { signal });
        return { name: output.name, blob: bytesToBlob(output.data, 'application/pdf') };
      }}
    />
  );
}
