'use client';

import { TextTransformShell } from '@/shells';
import { domResolver } from './dom';
import { convert } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function HtmlEntityEncoder() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.direction === 'encode' ? 'encoded.txt' : 'decoded.txt'),
      }}
      swap={(options) => ({ direction: options.direction === 'encode' ? 'decode' : 'encode' })}
      transform={(input, options) => {
        const { output, counted, loneSurrogates } = convert(input, options, domResolver);
        if (loneSurrogates > 0) {
          return { output, notice: { tone: 'warn', text: s.loneSurrogates(loneSurrogates) } };
        }
        const text =
          options.direction === 'encode' ? s.encodedCount(counted) : s.decodedCount(counted);
        return { output, notice: { tone: 'info', text } };
      }}
    />
  );
}
