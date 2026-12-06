'use client';

import { TextTransformShell } from '@/shells';
import { convertNames, describeResult } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PunycodeConverter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.direction === 'to-ascii' ? 'punycode.txt' : 'unicode.txt'),
      }}
      swap={(options) => ({
        direction: options.direction === 'to-ascii' ? 'to-unicode' : 'to-ascii',
      })}
      transform={async (input, options) => {
        const result = await convertNames(input, options);
        return { output: result.output, notice: describeResult(result) };
      }}
    />
  );
}
