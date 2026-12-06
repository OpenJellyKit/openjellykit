'use client';

import { TextTransformShell } from '@/shells';
import { cleanCsv } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CsvCleaner() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'cleaned.csv', mime: 'text/plain' }}
      transform={(input, options) => {
        const { output, tone, summary } = cleanCsv(input, options);
        return { output, notice: { tone, text: summary } };
      }}
    />
  );
}
