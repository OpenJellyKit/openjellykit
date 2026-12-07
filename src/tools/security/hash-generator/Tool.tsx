'use client';

import { useEffect } from 'react';
import { byteLength } from '@/lib/text';
import { createWorkerClient, workerCallback } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import type { HashWorkerApi } from './hash.worker';
import { createRunCache, hashReadout, type Digests } from './readout';
import { s } from './strings';
import { fields } from './options';

const worker = createWorkerClient<HashWorkerApi>(
  () => new Worker(new URL('./hash.worker.ts', import.meta.url), { type: 'module' }),
);

/*
 * The shell cancels and repeats `inspect` on every change, including each
 * character typed into the comparison field. Hashing is therefore tied to the
 * input and not to the request, so changing an option never hashes a large
 * file a second time, whether it has finished or is part of the way through.
 */
const hashes = createRunCache<File | string, { digests: Digests; size: number }>(
  async (input, { signal, progress }) => ({
    digests: await worker.run(
      (api) =>
        typeof input === 'string'
          ? api.hashText(input)
          : api.hashFile(input, workerCallback(progress)),
      signal,
    ),
    size: typeof input === 'string' ? byteLength(input) : input.size,
  }),
);

export default function HashGenerator() {
  // A run outlives the requests for it, so leaving the tool is what has to stop it.
  useEffect(() => () => hashes.clear(), []);

  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{
        label: s.text,
        placeholder: s.typeOrPasteTextTo,
        sample: s.theQuickBrownFox,
        rows: 6,
      }}
      file={{ title: s.orHashAFile, hint: s.anyTypeAnySize }}
      resultTitle={s.hashes}
      emptyHint={s.enterTextOrChoose}
      inspect={async ({ text, file }, options, { signal, progress }) => {
        const { digests, size } = await hashes.get(
          file ?? text,
          signal,
          file
            ? (fraction) =>
                progress(fraction, fraction > 0 ? `${Math.round(fraction * 100)}%` : s.readingFile)
            : undefined,
        );
        return hashReadout(digests, size, options);
      }}
    />
  );
}
