'use client';

import { InspectorShell } from '@/shells';
import { HEAD_BYTES, inspectHeaders } from './logic';
import { s } from './strings';

export default function EmailHeaderAnalyzer() {
  return (
    <InspectorShell
      source="both"
      input={{ label: s.inputLabel, placeholder: s.placeholder, sample: s.sample, rows: 12 }}
      file={{ title: s.fileTitle }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }) => {
        if (text !== undefined) return inspectHeaders(text);
        if (!file) return inspectHeaders('');
        // Headers come before the body, so the start of a large message is enough.
        const head = await file.slice(0, HEAD_BYTES).text();
        return inspectHeaders(head, file.size > HEAD_BYTES);
      }}
    />
  );
}
