'use client';

import { readText } from '@/lib/files';
import { InspectorShell } from '@/shells';
import { findPhrases } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RepeatedPhraseFinder() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{
        label: s.inputLabel,
        placeholder: s.placeholder,
        sample: s.sample,
        prose: true,
        rows: 12,
      }}
      file={{ title: s.fileTitle }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      delayMs={150}
      inspect={async ({ text, file }, options) =>
        findPhrases(file ? await readText(file) : text, options)
      }
    />
  );
}
