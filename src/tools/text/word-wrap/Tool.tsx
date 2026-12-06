'use client';

import { TextTransformShell } from '@/shells';
import { wordWrap } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function WordWrap() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, prose: true }}
      output={{ label: s.outputLabel, filename: 'wrapped.txt' }}
      transform={(input, options) => {
        const result = wordWrap(input, options);
        if (result.mode === 'unwrap') {
          return {
            output: result.output,
            notice: { tone: 'info', text: s.unwrapped(result.joined) },
          };
        }
        if (result.overflow > 0) {
          return {
            output: result.output,
            notice: { tone: 'warn', text: s.overflow(result.overflow, options.width) },
          };
        }
        return {
          output: result.output,
          notice: { tone: 'info', text: s.wrapped(result.changed, result.longest) },
        };
      }}
    />
  );
}
