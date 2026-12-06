'use client';

import { TextTransformShell } from '@/shells';
import { minifyJson } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function JsonMinifier() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'minified.json', mime: 'application/json' }}
      transform={(input) => {
        const { output, notice } = minifyJson(input);
        return { output, notice };
      }}
    />
  );
}
