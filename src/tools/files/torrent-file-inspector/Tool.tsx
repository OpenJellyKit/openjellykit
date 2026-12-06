'use client';

import { InspectorShell } from '@/shells';
import { inspectTorrent } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function TorrentFileInspector() {
  return (
    <InspectorShell
      fields={fields}
      source="file"
      file={{ title: s.dropTitle, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ file }, options, { signal }) => {
        if (!file) return { sections: [] };
        const bytes = new Uint8Array(await file.arrayBuffer());
        signal.throwIfAborted();
        return inspectTorrent(bytes, options);
      }}
    />
  );
}
