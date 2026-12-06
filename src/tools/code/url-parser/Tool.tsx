'use client';

import { InspectorShell } from '@/shells';
import { inspectUrl } from './logic';
import { s } from './strings';

export default function UrlParser() {
  return (
    <InspectorShell
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, sample: s.sample, rows: 4 }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={({ text }) => inspectUrl(text)}
    />
  );
}
