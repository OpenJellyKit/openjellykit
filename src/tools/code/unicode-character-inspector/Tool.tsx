'use client';

import { InspectorShell } from '@/shells';
import { inspectCharacters } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function UnicodeCharacterInspector() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, sample: s.sample, rows: 6 }}
      file={{ title: s.orChooseFile }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      layout="stack"
      inspect={async ({ text, file }, options) =>
        inspectCharacters(file ? await file.text() : text, options)
      }
    />
  );
}
