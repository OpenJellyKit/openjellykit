'use client';

import { TextTransformShell } from '@/shells';
import { convertDelimited } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function DotCase() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'converted.txt' }}
      transform={(input, options) => convertDelimited(input, options)}
      delayMs={60}
    />
  );
}
