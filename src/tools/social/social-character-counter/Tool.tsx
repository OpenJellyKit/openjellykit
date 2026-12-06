'use client';

import { InspectorShell } from '@/shells';
import { inspect } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SocialCharacterCounter() {
  return (
    <InspectorShell
      fields={fields}
      input={{
        label: s.inputLabel,
        placeholder: s.placeholder,
        sample: s.sample,
        prose: true,
        rows: 10,
      }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={({ text }) => inspect(text ?? '')}
    />
  );
}
