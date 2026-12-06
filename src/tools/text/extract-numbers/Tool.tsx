'use client';

import { TextTransformShell } from '@/shells';
import { extractNumbers } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ExtractNumbers() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, prose: true }}
      output={{ label: s.outputLabel, filename: 'numbers.txt' }}
      transform={(input, options) => extractNumbers(input, options)}
    />
  );
}
