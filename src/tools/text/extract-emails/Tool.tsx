'use client';

import { TextTransformShell } from '@/shells';
import { extract } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ExtractEmails() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.find === 'emails' ? 'emails.txt' : 'links.txt'),
        mime: 'text/plain',
      }}
      transform={(input, options) => extract(input, options)}
      delayMs={100}
    />
  );
}
