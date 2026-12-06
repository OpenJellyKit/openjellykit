'use client';

import { InspectorShell } from '@/shells';
import { inspectMissing } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CsvMissingValues() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, sample: s.sample, rows: 8 }}
      file={{ title: s.dropTitle }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, options, { signal }) => {
        const source = file ? await file.text() : (text ?? '');
        signal.throwIfAborted();
        return inspectMissing(source, options);
      }}
    />
  );
}
