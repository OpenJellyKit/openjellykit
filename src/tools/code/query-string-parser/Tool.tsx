'use client';

import { InspectorShell } from '@/shells';
import { inspectQuery } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function QueryStringParser() {
  return (
    <InspectorShell
      fields={fields}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, sample: s.sample, rows: 5 }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={({ text }, options) => inspectQuery(text, options)}
    />
  );
}
