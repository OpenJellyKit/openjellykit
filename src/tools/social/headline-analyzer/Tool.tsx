'use client';

import { InspectorShell } from '@/shells';
import { inspect } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function HeadlineAnalyzer() {
  return (
    <InspectorShell
      fields={fields}
      input={{
        label: s.inputLabel,
        placeholder: s.inputPlaceholder,
        sample: s.sample,
        prose: true,
        rows: 6,
      }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={({ text }, options) => inspect(text, options)}
    />
  );
}
