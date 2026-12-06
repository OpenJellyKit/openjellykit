'use client';

import { TextTransformShell } from '@/shells';
import { useToolRuntime } from '@/ui';
import { convert } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function UrlEncoder() {
  // A route that opens in decode mode gets a sample worth decoding.
  const decodeFirst = useToolRuntime()?.initialValues?.mode === 'decode';
  return (
    <TextTransformShell
      fields={fields}
      sample={decodeFirst ? s.decodeSample : s.encodeSample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.resultLabel,
        filename: (options) => (options.mode === 'encode' ? 'encoded.txt' : 'decoded.txt'),
      }}
      swap={(options) => ({ mode: options.mode === 'encode' ? 'decode' : 'encode' })}
      transform={(input, options) => {
        const { output, note } = convert(input, options);
        return note ? { output, notice: { tone: 'info', text: note } } : output;
      }}
    />
  );
}
