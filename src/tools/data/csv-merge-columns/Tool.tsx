'use client';

import { TextTransformShell } from '@/shells';
import { mergeColumns } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CsvMergeColumns() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.resultLabel, filename: 'merged.csv', mime: 'text/csv' }}
      transform={async (input, options) => {
        const { output, summary } = await mergeColumns(input, options);
        return { output, notice: { tone: 'ok', text: summary } };
      }}
    />
  );
}
