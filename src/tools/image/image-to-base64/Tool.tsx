'use client';

import { readBytes } from '@/lib/files';
import { InspectorShell } from '@/shells';
import { buildReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ImageToBase64() {
  return (
    <InspectorShell
      fields={fields}
      source="file"
      file={{ title: s.dropAnImage }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      layout="stack"
      inspect={async ({ file }, options, { signal, progress }) => {
        if (!file) return { sections: [] };
        progress(null, s.reading);
        const bytes = await readBytes(file);
        signal.throwIfAborted();
        return buildReadout(bytes, options);
      }}
    />
  );
}
