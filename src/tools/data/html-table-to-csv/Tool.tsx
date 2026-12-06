'use client';

import { TextTransformShell } from '@/shells';
import { extractTables } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const FILES: Record<Options['format'], string> = {
  csv: 'tables.csv',
  tsv: 'tables.tsv',
  json: 'tables.json',
};

export default function HtmlTableToCsv() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => FILES[options.format],
        mime: 'text/plain',
      }}
      transform={(input, options) => {
        const { output, summary, notes } = extractTables(input, options);
        return { output, notice: { tone: 'ok', text: [summary, ...notes].join(' ') } };
      }}
    />
  );
}
