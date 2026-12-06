'use client';

import { TextTransformShell } from '@/shells';
import { convert } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function JsonToXml() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'data.xml', mime: 'application/xml' }}
      transform={(input, options) => {
        const { output, summary, warnings } = convert(input, options);
        return {
          output,
          notice:
            warnings.length > 0
              ? { tone: 'warn', text: [summary, ...warnings].join(' ') }
              : { tone: 'ok', text: summary },
        };
      }}
    />
  );
}
