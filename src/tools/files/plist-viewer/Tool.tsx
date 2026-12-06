'use client';

import { InspectorShell } from '@/shells';
import { plistReadout, readPlistBytes, readPlistText } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PlistViewer() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{ label: s.inputLabel, placeholder: s.placeholder, sample: s.sample, rows: 12 }}
      file={{ title: s.dropTitle, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, options, { signal }) => {
        if (file) {
          const bytes = new Uint8Array(await file.arrayBuffer());
          signal.throwIfAborted();
          return plistReadout(readPlistBytes(bytes), options);
        }
        if (!text?.trim()) return { sections: [] };
        return plistReadout(readPlistText(text), options);
      }}
    />
  );
}
