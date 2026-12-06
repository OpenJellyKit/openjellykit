'use client';

import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { countPages, listNote, mergedFileName, mergePdfs } from './logic';
import { s } from './strings';

/** Fewest readable files worth merging, as `accepts.minFiles` in meta.ts says. */
const MIN_FILES = 2;

/** Page counts, as they are worked out for the queue: the headline adds them up. */
const pagesOf = new WeakMap<File, number>();
/** The files that went into a merged PDF: the ones given, less any encrypted one left out. */
const mergedFrom = new WeakMap<Blob, readonly File[]>();

export default function MergePdf() {
  return (
    <FileConverterShell
      mode="combine"
      actionLabel={s.mergePdfs}
      dropTitle={s.dropPdfsHere}
      dropHint={s.orClickToChoose}
      describe={async (file) => {
        const input = { name: file.name, data: await readBytes(file) };
        try {
          const pages = await countPages(input);
          pagesOf.set(file, pages);
          return s.pageCount(pages);
        } catch {
          // An encrypted file is marked as soon as it is added, and left out of the merge.
          return listNote(input);
        }
      }}
      headline={({ inputs, outputs }) => {
        // Only what is in the PDF is counted: a file left out is neither a file nor its pages.
        const merged = (outputs[0] && mergedFrom.get(outputs[0].blob)) ?? inputs;
        const counts = merged.map((file) => pagesOf.get(file));
        const known = counts.every((count) => count !== undefined);
        const total = counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
        return {
          headline: s.merged(merged.length),
          detail: known ? s.pageCount(total) : '',
        };
      }}
      combine={async (files, _options, { signal, progress }) => {
        const inputs = [];
        for (const file of files) {
          signal.throwIfAborted();
          inputs.push({ name: file.name, data: await readBytes(file) });
        }
        // The merge reports the file it is on, then whether it left that one out.
        let at = 0;
        const leftOut = new Set<File>();
        const merged = await mergePdfs(inputs, {
          signal,
          onProgress: (done, total, name) => {
            at = done;
            progress(done / total, s.adding(name));
          },
          leaveOutEncrypted: true,
          onLeftOut: () => {
            const file = files[at];
            if (file) leftOut.add(file);
          },
          minFiles: MIN_FILES,
        });
        const blob = bytesToBlob(merged, 'application/pdf');
        mergedFrom.set(
          blob,
          files.filter((file) => !leftOut.has(file)),
        );
        return {
          name: mergedFileName(files.map((file) => file.name)),
          blob,
        };
      }}
    />
  );
}
