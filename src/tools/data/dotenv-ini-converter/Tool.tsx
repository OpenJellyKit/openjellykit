'use client';

import { TextTransformShell } from '@/shells';
import { convertConfig } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const FILES: Record<Options['to'], string> = {
  json: 'config.json',
  yaml: 'config.yaml',
  env: 'config.env',
  ini: 'config.ini',
};

export default function DotenvIniConverter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => FILES[options.to],
        mime: 'text/plain',
      }}
      transform={async (input, options) => {
        const { output, summary, warnings } = await convertConfig(input, options);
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
