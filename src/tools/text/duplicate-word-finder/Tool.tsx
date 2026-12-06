'use client';

import { readText } from '@/lib/files';
import { InspectorShell } from '@/shells';
import { findDuplicates } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function DuplicateWordFinder() {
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
      delayMs={120}
      inspect={async ({ text, file }, options) =>
        findDuplicates(file ? await readText(file) : text, options)
      }
    />
  );
}
