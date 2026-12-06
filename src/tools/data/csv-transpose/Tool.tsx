'use client';

import { TextTransformShell } from '@/shells';
import { transposeCsv } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CsvTranspose() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.resultLabel, filename: 'transposed.csv', mime: 'text/csv' }}
      transform={async (input, options) => {
        const { output, summary } = await transposeCsv(input, options);
        return { output, notice: { tone: 'ok', text: summary } };
      }}
    />
  );
}
