'use client';

import { TextTransformShell } from '@/shells';
import { splitColumn } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CsvSplitColumn() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.resultLabel, filename: 'split.csv', mime: 'text/csv' }}
      transform={async (input, options) => {
        const { output, summary } = await splitColumn(input, options);
        return { output, notice: { tone: 'ok', text: summary } };
      }}
    />
  );
}
