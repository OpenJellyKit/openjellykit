'use client';

import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import type { BcryptWorkerApi } from './bcrypt.worker';
import { hashReadout, parseHash, verifyReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * Bcrypt is slow on purpose. It runs in a worker so typing stays responsive,
 * and so a run made stale by the next keystroke is stopped rather than left
 * to finish.
 */
const worker = createWorkerClient<BcryptWorkerApi>(
  () => new Worker(new URL('./bcrypt.worker.ts', import.meta.url), { type: 'module' }),
);

export default function BcryptGenerator() {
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
          // Validate first, so a malformed hash is reported before any work starts.
          parseHash(options.hash);
          progress(null, s.checking);
          const matches = await worker.run((api) => api.verifyPassword(text, options.hash), signal);
          return verifyReadout(text, options.hash, matches);
        }
        progress(null, s.hashing);
        const hash = await worker.run((api) => api.hashPassword(text, options.cost), signal);
        return hashReadout(text, hash);
      }}
    />
  );
}
