'use client';

import { TextTransformShell } from '@/shells';
import { convertText } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function TextToHex() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.mode === 'encode' ? `${options.format}.txt` : 'text.txt'),
      }}
      swap={(options) => ({ mode: options.mode === 'encode' ? 'decode' : 'encode' })}
      transform={(input, options) => {
        const { output, note } = convertText(input, options);
        return note ? { output, notice: { tone: 'warn', text: note } } : output;
      }}
    />
  );
}
