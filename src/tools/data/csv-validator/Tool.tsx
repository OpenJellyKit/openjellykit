'use client';

import { InspectorShell } from '@/shells';
import { decodeBytes, validateCsv, type Decoded } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CsvValidator() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, sample: s.sample, rows: 10 }}
      file={{ title: s.dropFile }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, options, { signal, progress }) => {
        let decoded: Decoded;
        if (file) {
          progress(null, s.reading);
          const bytes = new Uint8Array(await file.arrayBuffer());
          signal.throwIfAborted();
          decoded = decodeBytes(bytes);
        } else {
          decoded = { text: text ?? '', encoding: 'text', invalid: null };
        }
        progress(null, s.checking);
        return validateCsv(decoded, options).readout;
      }}
    />
  );
}
