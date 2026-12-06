'use client';

import { readText } from '@/lib/files';
import { InspectorShell } from '@/shells';
import { inspect } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function KeywordDensityChecker() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      optionsPlacement="side"
      input={{
        label: s.inputLabel,
        placeholder: s.inputPlaceholder,
        sample: s.sample,
        prose: true,
        rows: 14,
      }}
      file={{ title: s.dropFile }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, options) =>
        file ? inspect(await readText(file), options, file.name) : inspect(text, options)
      }
    />
  );
}
