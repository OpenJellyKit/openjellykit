'use client';

import { InspectorShell } from '@/shells';
import { fields } from './options';
import { s } from './strings';

export default function ColorGamutChecker() {
  return (
    <InspectorShell
      fields={fields}
      input={{ label: s.inputLabel, placeholder: s.placeholder, sample: s.sample, rows: 6 }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text }, options) => {
        const { inspect } = await import('./logic');
        return inspect(text ?? '', options);
      }}
    />
  );
}
