'use client';

import { TextTransformShell } from '@/shells';
import { jsonToTypeScript } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function JsonToTypescript() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'types.ts', mime: 'application/typescript' }}
      transform={(input, options) => {
        const { output, count } = jsonToTypeScript(input, options);
        return { output, notice: { tone: 'ok', text: s.summary(count) } };
      }}
    />
  );
}
