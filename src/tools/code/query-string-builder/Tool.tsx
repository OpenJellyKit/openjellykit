'use client';

import { TextTransformShell } from '@/shells';
import { build } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function QueryStringBuilder() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.resultLabel, filename: 'query.txt' }}
      transform={(input, options) => {
        const result = build(input, options);
        return {
          output: result.output,
          notice: { tone: 'info', text: s.built(result.parameters, result.names) },
        };
      }}
    />
  );
}
