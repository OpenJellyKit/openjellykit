'use client';

import { TextTransformShell } from '@/shells';
import { cleanText } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function TextCleaner() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'cleaned.txt' }}
      transform={(input, options) => {
        const result = cleanText(input, options);
        if (result.linesOut === 0) {
          return { output: '', notice: { tone: 'warn', text: s.noLines } };
        }
        return {
          output: result.output,
          notice: {
            tone: 'info',
            text: s.summary(
              result.linesIn,
              result.linesOut,
              result.duplicatesRemoved,
              result.emptyRemoved,
            ),
          },
        };
      }}
    />
  );
}
