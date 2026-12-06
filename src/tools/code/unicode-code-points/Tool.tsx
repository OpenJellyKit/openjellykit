'use client';

import { TextTransformShell } from '@/shells';
import { convertCodePoints } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function UnicodeCodePoints() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.mode === 'encode' ? 'code-points.txt' : 'text.txt'),
      }}
      swap={(options) => ({ mode: options.mode === 'encode' ? 'decode' : 'encode' })}
      transform={(input, options) => convertCodePoints(input, options)}
    />
  );
}
