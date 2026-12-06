'use client';

import { TextTransformShell } from '@/shells';
import { transform } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function EmailListCleaner() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) =>
          options.show === 'rejected' ? 'rejected-entries.txt' : 'clean-email-list.txt',
        mime: 'text/plain',
      }}
      transform={(input, options) => transform(input, options)}
      delayMs={150}
    />
  );
}
