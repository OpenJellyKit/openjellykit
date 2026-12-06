'use client';

import { TextTransformShell } from '@/shells';
import { formatCsv } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CsvFormatter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'tidied.csv', mime: 'text/plain' }}
      transform={(input, options) => {
        const { output, tone, summary } = formatCsv(input, options);
        return { output, notice: { tone, text: summary } };
      }}
    />
  );
}
