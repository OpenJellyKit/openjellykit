'use client';

import { InspectorShell } from '@/shells';
import { inspect } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function HomoglyphDetector() {
  return (
    <InspectorShell
      fields={fields}
      input={{ label: s.inputLabel, placeholder: s.placeholder, sample: s.sample, rows: 6 }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={({ text }) => inspect(text)}
    />
  );
}
