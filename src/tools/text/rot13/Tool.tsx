'use client';

import { TextTransformShell } from '@/shells';
import { transform } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function Rot13() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'rotated.txt' }}
      swap={(o) =>
        o.cipher === 'caesar' ? { direction: o.direction === 'encode' ? 'decode' : 'encode' } : {}
      }
      transform={(input, options) => transform(input, options)}
    />
  );
}
