'use client';

import { readBytes } from '@/lib/files';
import { InspectorShell } from '@/shells';
import { inspectPhoto } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ImageMetadataViewer() {
  return (
    <InspectorShell
      fields={fields}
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
