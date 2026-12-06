'use client';

import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import type { Argon2WorkerApi } from './argon2.worker';
import { hashReadout, paramsFromOptions, parseEncoded, verifyReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * Argon2 is slow and memory-hungry on purpose. It runs in a worker so typing
 * stays responsive, and a run made stale by the next keystroke or option change
 * is stopped (the worker is terminated, freeing its memory) rather than left to
 * finish.
 */
const worker = createWorkerClient<Argon2WorkerApi>(
  () => new Worker(new URL('./argon2.worker.ts', import.meta.url), { type: 'module' }),
);

export default function Argon2Hash() {
  return (
    <InspectorShell
      fields={fields}
      source="text"
      optionsPlacement="side"
      input={{
        label: s.password,
        placeholder: s.passwordPlaceholder,
        sample: s.sample,
        rows: 3,
      }}
      resultTitle={s.result}
      emptyHint={s.emptyHint}
      inspect={async ({ text }, options, { signal, progress }) => {
        if (options.mode === 'verify') {
          // Read the hash here first, so a malformed one is reported before any work starts.
          const parsed = parseEncoded(options.encoded);
          progress(null, s.checking);
          const matches = await worker.run(
            (api) => api.verifyPassword(text, options.encoded),
            signal,
          );
          return verifyReadout(parsed, matches);
        }
        const params = paramsFromOptions(options);
        progress(null, s.hashing);
        const result = await worker.run((api) => api.hashPassword(text, params), signal);
        return hashReadout(result, options.salt === 'random');
      }}
    />
  );
}
