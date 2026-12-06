'use client';

import { InspectorShell } from '@/shells';
import { inspect } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function EmailSubjectTester() {
  return (
    <InspectorShell
      fields={fields}
      optionsPlacement="side"
      input={{
        label: s.inputLabel,
        placeholder: s.inputPlaceholder,
        sample: s.sample,
        prose: true,
        rows: 6,
      }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={({ text }, options) => inspect(text ?? '', options)}
    />
  );
}
