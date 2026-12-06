'use client';

import { TextTransformShell } from '@/shells';
import { transform } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function XmlFormatter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.mode === 'minify' ? 'minified.xml' : 'formatted.xml'),
        mime: 'application/xml',
      }}
      transform={(input, options) => {
        const { output, summary } = transform(input, options);
        return { output, notice: { tone: 'ok', text: summary } };
      }}
    />
  );
}
