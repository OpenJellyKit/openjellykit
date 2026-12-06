'use client';

import { InspectorShell } from '@/shells';
import { checkPalindrome } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PalindromeChecker() {
  return (
    <InspectorShell
      fields={fields}
      input={{
        label: s.inputLabel,
        placeholder: s.placeholder,
        sample: s.sample,
        prose: true,
        rows: 6,
      }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={({ text }, options) => checkPalindrome(text, options)}
    />
  );
}
