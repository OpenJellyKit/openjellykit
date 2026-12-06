'use client';

import { InspectorShell } from '@/shells';
import { inspectNormalization } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function UnicodeNormalizer() {
  return (
    <InspectorShell
      fields={fields}
      input={{
        label: s.inputLabel,
        placeholder: s.inputPlaceholder,
        sample: s.sample,
        prose: true,
      }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={({ text }, options) => inspectNormalization(text ?? '', options)}
    />
  );
}
