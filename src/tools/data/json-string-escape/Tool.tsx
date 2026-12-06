'use client';

import { TextTransformShell } from '@/shells';
import { convert } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function JsonStringEscape() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (o) => (o.direction === 'escape' ? 'string.json' : 'text.txt'),
        mime: 'text/plain',
      }}
      swap={(o) => ({ direction: o.direction === 'escape' ? 'unescape' : 'escape' })}
      transform={(input, options) => convert(input, options)}
    />
  );
}
