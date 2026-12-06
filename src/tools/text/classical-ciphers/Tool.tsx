'use client';

import { TextTransformShell } from '@/shells';
import { transform } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ClassicalCiphers() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.placeholder }}
      output={{
        label: s.outputLabel,
        filename: (o) => (o.direction === 'decode' ? 'decoded.txt' : 'encoded.txt'),
      }}
      swap={(o) => ({ direction: o.direction === 'encode' ? 'decode' : 'encode' })}
      transform={(input, options) => transform(input, options)}
    />
  );
}
