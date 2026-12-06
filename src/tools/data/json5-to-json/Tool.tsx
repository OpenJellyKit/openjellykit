'use client';

import { TextTransformShell } from '@/shells';
import { json5ToJson } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function Json5ToJson() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'data.json', mime: 'application/json' }}
      transform={async (input, options) => {
        const { output, summary, warnings } = await json5ToJson(input, options);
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
