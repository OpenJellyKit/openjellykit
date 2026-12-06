'use client';

import { InspectorShell } from '@/shells';
import { analysisReadout, analyzeUrl } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SuspiciousUrlAnalyzer() {
  return (
    <InspectorShell
      fields={fields}
      source="text"
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, sample: s.sample, rows: 4 }}
      resultTitle={s.result}
      emptyHint={s.emptyHint}
      inspect={async ({ text }) => analysisReadout(await analyzeUrl(text))}
    />
  );
}
