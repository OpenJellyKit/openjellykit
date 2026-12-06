'use client';

import { TextTransformShell } from '@/shells';
import { convert } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function Base58Base85Codec() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) =>
          options.mode === 'encode' ? `${options.encoding}.txt` : 'decoded.txt',
      }}
      swap={(options) => ({ mode: options.mode === 'encode' ? 'decode' : 'encode' })}
      transform={(input, options) => {
        const { output, note } = convert(input, options);
        return note ? { output, notice: { tone: 'warn', text: note } } : output;
      }}
    />
  );
}
