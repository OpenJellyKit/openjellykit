'use client';

import { code } from '@/lib/strings';
import { TextTransformShell } from '@/shells';
import { pivot } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const FILES: Record<Options['output'], string> = {
  csv: 'pivot.csv',
  tsv: 'pivot.tsv',
  markdown: 'pivot.md',
  text: code`pivot.txt`,
};

export default function CsvPivotTable() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => FILES[options.output],
        mime: 'text/plain',
      }}
      transform={async (input, options) => {
        const { output, summary, warnings } = await pivot(input, options);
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
