'use client';

import { TextTransformShell } from '@/shells';
import { lineNumbers } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function LineNumbers() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'numbered.txt' }}
      transform={(input, options) => {
        const result = lineNumbers(input, options);
        if (result.mode === 'unchanged') {
          return {
            output: result.output,
            notice: { tone: 'warn', text: s.notNumbered(result.firstUnnumbered) },
          };
        }
        const text =
          result.mode === 'add'
            ? s.numbered(result.count, result.first, result.last)
            : s.stripped(result.count);
        return { output: result.output, notice: { tone: 'info', text } };
      }}
    />
  );
}
