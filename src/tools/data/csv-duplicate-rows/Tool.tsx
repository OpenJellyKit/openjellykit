'use client';

import { TextTransformShell } from '@/shells';
import { findDuplicates } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CsvDuplicateRows() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) =>
          options.output === 'unique' ? 'deduplicated.csv' : 'duplicates.csv',
        mime: 'text/plain',
      }}
      transform={(input, options) => {
        const { output, tone, summary } = findDuplicates(input, options);
        return { output, notice: { tone, text: summary } };
      }}
    />
  );
}
