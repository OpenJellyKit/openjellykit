'use client';

import { TextTransformShell } from '@/shells';
import { convertToPlain } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function FancyToPlainText() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, prose: true }}
      output={{ label: s.outputLabel, filename: 'plain.txt', prose: true }}
      transform={(input, options) => convertToPlain(input, options)}
    />
  );
}
