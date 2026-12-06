'use client';

import { InspectorShell } from '@/shells';
import { inspectExecutable } from './logic';
import { s } from './strings';

// Linux programs and libraries usually have no extension at all, so the file
// picker offers every file; the signature check in logic.ts decides.
const ANY_FILE: readonly string[] = [];

export default function PeElfInspector() {
  return (
    <InspectorShell
      source="file"
      file={{ accept: ANY_FILE, title: s.dropTitle, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ file }, _options, { signal }) => {
        if (!file) return { sections: [] };
        const bytes = new Uint8Array(await file.arrayBuffer());
        signal.throwIfAborted();
        return inspectExecutable(bytes);
      }}
    />
  );
}
