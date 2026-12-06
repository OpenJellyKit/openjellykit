'use client';

import { readBytes } from '@/lib/files';
import { InspectorShell } from '@/shells';
import { inspectPhoto } from './logic';
import { s } from './strings';

export default function ExifViewer() {
  return (
    <InspectorShell
      source="file"
      file={{ title: s.dropTitle, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ file }, _options, { signal }) => {
        if (!file) return { sections: [] };
        const bytes = await readBytes(file);
        signal.throwIfAborted();
        return inspectPhoto(bytes);
      }}
    />
  );
}
