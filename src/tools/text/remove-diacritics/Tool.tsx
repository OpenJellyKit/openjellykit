'use client';

import { TextTransformShell } from '@/shells';
import { removeDiacritics } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RemoveDiacritics() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, prose: true }}
      output={{ label: s.outputLabel, filename: 'plain-text.txt', prose: true }}
      transform={(input, options) => {
        const result = removeDiacritics(input, options);
        const changed = result.marks + result.letters > 0;
        return {
          output: result.output,
          notice: changed
            ? { tone: 'info', text: s.removed(result.marks, result.letters) }
            : { tone: 'neutral', text: s.nothingToRemove },
        };
      }}
    />
  );
}
