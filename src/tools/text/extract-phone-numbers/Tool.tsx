'use client';

import { TextTransformShell } from '@/shells';
import { extractPhoneNumbers } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ExtractPhoneNumbers() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, prose: true }}
      output={{ label: s.outputLabel, filename: 'phone-numbers.txt' }}
      transform={(input, options) => extractPhoneNumbers(input, options)}
    />
  );
}
