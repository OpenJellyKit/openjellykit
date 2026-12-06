'use client';

import { TextTransformShell } from '@/shells';
import { convertTable } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const FILES: Record<Options['to'], string> = {
  markdown: 'table.md',
  csv: 'table.csv',
  tsv: 'table.tsv',
  html: 'table.html',
  json: 'table.json',
  latex: 'table.tex',
  ascii: 'table.txt',
  box: 'table.txt',
};

export default function TableFormatConverter() {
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
      transform={(input, options) => {
        const { output, summary, warnings } = convertTable(input, options);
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
