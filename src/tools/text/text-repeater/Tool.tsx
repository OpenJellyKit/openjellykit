'use client';

import { TextTransformShell } from '@/shells';
import { repeatText } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function TextRepeater() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'repeated.txt' }}
      transform={(input, options) => {
        const result = repeatText(input, options);
        return {
          output: result.output,
          notice: { tone: 'info', text: s.repeated(result.count, result.characters) },
        };
      }}
    />
  );
}
