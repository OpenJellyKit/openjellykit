'use client';

import { readText } from '@/lib/files';
import { InspectorShell } from '@/shells';
import { letterFrequency } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function LetterFrequency() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{
        label: s.inputLabel,
        placeholder: s.placeholder,
        sample: s.sample,
        prose: true,
        rows: 10,
      }}
      file={{ title: s.fileTitle }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, options) =>
        letterFrequency(file ? await readText(file) : text, options)
      }
    />
  );
}
