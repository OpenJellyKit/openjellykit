'use client';

import { extractPdfText } from '@/engines/pdf-text';
import { isAbortError } from '@/lib/errors';
import { readBytes } from '@/lib/files';
import { InspectorShell, type InspectorContext } from '@/shells';
import { countPage, wordCountReadout, type PageCount } from './logic';
import { fields } from './options';
import { s } from './strings';

// Changing the reading speed rebuilds the report without reading the PDF again.
const counted = new WeakMap<File, Promise<PageCount[]>>();

async function countsFor(file: File, { signal, progress }: InspectorContext): Promise<PageCount[]> {
  for (;;) {
    let counts = counted.get(file);
    if (!counts) {
      progress(null, s.loadingEngine);
      counts = (async () => {
        const { pages } = await extractPdfText(await readBytes(file), {
          signal,
          onPage: (done, total) => progress(done / total, s.pageOf(done + 1, total)),
        });
        return pages.map(countPage);
      })();
      counted.set(file, counts);
    }
    try {
      return await counts;
    } catch (error) {
      if (counted.get(file) === counts) counted.delete(file);
      // A read cancelled for an earlier run is started again for this one.
      if (signal.aborted || !isAbortError(error)) throw error;
    }
  }
}

export default function PdfWordCounter() {
  return (
    <InspectorShell
      fields={fields}
      source="file"
      file={{ title: s.dropTitle, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      // With source="file", the shell only calls this once a file is chosen.
      inspect={async ({ file }, options, context) =>
        wordCountReadout(await countsFor(file as File, context), options)
      }
    />
  );
}
