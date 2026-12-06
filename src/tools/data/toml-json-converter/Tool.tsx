'use client';

import { TextTransformShell } from '@/shells';
import { convert } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function TomlJsonConverter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.direction === 'toml-to-json' ? 'data.json' : 'data.toml'),
        mime: 'text/plain',
      }}
      swap={(options) => ({
        direction: options.direction === 'toml-to-json' ? 'json-to-toml' : 'toml-to-json',
      })}
      transform={async (input, options) => {
        const { output, summary, warnings } = await convert(input, options);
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
