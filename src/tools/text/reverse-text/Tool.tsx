'use client';

import { TextTransformShell } from '@/shells';
import { reverseText } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ReverseText() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.placeholder }}
      output={{ label: s.outputLabel, filename: 'reversed.txt' }}
      transform={(input, options) => reverseText(input, options)}
    />
  );
}
