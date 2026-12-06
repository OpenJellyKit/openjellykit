'use client';

import { TextTransformShell } from '@/shells';
import { convertDelimiter } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CsvDelimiterConverter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.to === 'tab' ? 'data.tsv' : 'data.csv'),
        mime: 'text/plain',
      }}
      transform={(input, options) => {
        const { output, tone, summary } = convertDelimiter(input, options);
        return { output, notice: { tone, text: summary } };
      }}
    />
  );
}
