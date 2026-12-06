'use client';

import { TextTransformShell } from '@/shells';
import { addPrefixSuffix } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function AddPrefixSuffix() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'lines.txt' }}
      transform={(input, options) => {
        const result = addPrefixSuffix(input, options);
        return { output: result.output, notice: { tone: 'info', text: s.changed(result.changed) } };
      }}
    />
  );
}
