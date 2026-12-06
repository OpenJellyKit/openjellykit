'use client';

import { InspectorShell } from '@/shells';
import { inspect } from './logic';
import { s } from './strings';

export default function SecurityHeadersAnalyzer() {
  return (
    <InspectorShell
      input={{ label: s.inputLabel, placeholder: s.placeholder, sample: s.sample, rows: 12 }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={({ text }) => inspect(text)}
    />
  );
}
