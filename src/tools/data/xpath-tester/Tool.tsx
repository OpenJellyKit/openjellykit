'use client';

import { InspectorShell } from '@/shells';
import { inspect } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function XpathTester() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{
        label: s.inputLabel,
        placeholder: s.inputPlaceholder,
        sample: s.sample,
        rows: 14,
      }}
      file={{ title: s.dropFile }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, options) =>
        inspect(text ?? (file ? await file.text() : ''), options)
      }
    />
  );
}
