'use client';

import { TextTransformShell } from '@/shells';
import { convertBase32 } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function Base32Codec() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.mode === 'encode' ? 'base32.txt' : 'decoded.txt'),
      }}
      swap={(options) => ({ mode: options.mode === 'encode' ? 'decode' : 'encode' })}
      transform={(input, options) => {
        const { output, note } = convertBase32(input, options);
        return note ? { output, notice: { tone: 'warn', text: note } } : output;
      }}
    />
  );
}
