'use client';

import { InspectorShell } from '@/shells';
import { apkReadout, inspectApk } from './logic';
import { s } from './strings';

export default function ApkInspector() {
  return (
    <InspectorShell
      source="file"
      file={{ title: s.dropTitle, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ file }, _options, { signal }) => {
        if (!file) return { sections: [] };
        // Only the slices that are needed are read: the directory, the manifest, resources.arsc.
        const report = await inspectApk(async (offset, length) => {
          signal.throwIfAborted();
          return new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
        }, file.size);
        return apkReadout(report);
      }}
    />
  );
}
