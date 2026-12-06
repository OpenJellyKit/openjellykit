'use client';

import { TextTransformShell } from '@/shells';
import { convertEscapes } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function UnicodeEscapeConverter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.mode === 'encode' ? 'escaped.txt' : 'unescaped.txt'),
      }}
      swap={(options) => ({ mode: options.mode === 'encode' ? 'decode' : 'encode' })}
      transform={(input, options) => {
        const { output, note, tone } = convertEscapes(input, options);
        return note ? { output, notice: { tone: tone ?? 'info', text: note } } : output;
      }}
    />
  );
}
