'use client';

import { TextTransformShell } from '@/shells';
import { convert } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function JwkPemConverter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.resultLabel, filename: 'key.txt' }}
      transform={async (input, options) => {
        const result = await convert(input, options);
        const done =
          result.direction === 'jwk-to-pem' ? s.toPem(result.count) : s.toJwk(result.count);
        return {
          output: result.output,
          notice: result.private
            ? { tone: 'warn', text: s.privateWarning }
            : { tone: 'info', text: done },
        };
      }}
    />
  );
}
