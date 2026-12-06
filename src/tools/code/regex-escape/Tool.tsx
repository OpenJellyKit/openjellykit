'use client';

import { TextTransformShell } from '@/shells';
import { escapeRegex } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RegexEscape() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'pattern.txt' }}
      transform={(input, options) => escapeRegex(input, options)}
    />
  );
}
