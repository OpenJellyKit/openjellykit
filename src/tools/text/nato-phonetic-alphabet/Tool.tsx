'use client';

import { TextTransformShell } from '@/shells';
import { translate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function NatoPhoneticAlphabet() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.placeholder }}
      output={{
        label: s.outputLabel,
        filename: (o) => (o.direction === 'encode' ? 'spelled.txt' : 'decoded.txt'),
      }}
      swap={(o) => ({ direction: o.direction === 'encode' ? 'decode' : 'encode' })}
      transform={(input, options) => translate(input, options)}
    />
  );
}
