'use client';

import { TextTransformShell } from '@/shells';
import { convert } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function JsonFlatten() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (o) => (o.direction === 'flatten' ? 'flattened.json' : 'unflattened.json'),
        mime: 'application/json',
      }}
      swap={(o) => ({ direction: o.direction === 'flatten' ? 'unflatten' : 'flatten' })}
      transform={(input, options) => convert(input, options)}
    />
  );
}
