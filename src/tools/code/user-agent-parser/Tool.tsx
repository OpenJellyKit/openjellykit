'use client';

import { InspectorShell } from '@/shells';
import { inspectUserAgent } from './logic';
import { s } from './strings';

export default function UserAgentParser() {
  // Tools render on the client only, so the browser's own string is available as the sample.
  const own = typeof navigator === 'undefined' ? undefined : navigator.userAgent;
  return (
    <InspectorShell
      input={{ label: s.inputLabel, placeholder: s.placeholder, sample: own, rows: 4 }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={({ text }) => inspectUserAgent(text)}
    />
  );
}
