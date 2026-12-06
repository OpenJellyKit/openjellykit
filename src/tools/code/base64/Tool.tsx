'use client';

import { TextTransformShell } from '@/shells';
import { convertBase64 } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function Base64Tool() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.resultLabel,
        filename: (options) => (options.mode === 'encode' ? 'encoded.txt' : 'decoded.txt'),
      }}
      swap={(options) => ({ mode: options.mode === 'encode' ? 'decode' : 'encode' })}
      transform={(input, options) => {
        const { output, note } = convertBase64(input, options);
        return note ? { output, notice: { tone: 'warn', text: note } } : output;
      }}
    />
  );
}
