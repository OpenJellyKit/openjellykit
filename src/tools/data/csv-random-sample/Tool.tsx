'use client';

import { TextTransformShell } from '@/shells';
import { sampleCsv } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CsvRandomSample() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.resultLabel, filename: 'sample.csv', mime: 'text/csv' }}
      transform={async (input, options) => {
        const { output, summary, complete } = await sampleCsv(input, options);
        return { output, notice: { tone: complete ? 'warn' : 'ok', text: summary } };
      }}
    />
  );
}
