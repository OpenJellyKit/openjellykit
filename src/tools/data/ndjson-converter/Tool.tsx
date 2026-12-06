'use client';

import { TextTransformShell } from '@/shells';
import { convertNdjson } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function NdjsonConverter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.to === 'json' ? 'data.json' : 'data.ndjson'),
        mime: 'text/plain',
      }}
      swap={(options) => ({ to: options.to === 'json' ? 'ndjson' : 'json' })}
      transform={(input, options) => {
        const { output, summary, warnings } = convertNdjson(input, options);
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
