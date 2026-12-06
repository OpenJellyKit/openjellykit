'use client';

import { TextTransformShell } from '@/shells';
import { sortFilter } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CsvSortFilter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.resultLabel, filename: 'sorted.csv', mime: 'text/csv' }}
      transform={async (input, options) => {
        const { output, summary } = await sortFilter(input, options);
        return { output, notice: { tone: 'ok', text: summary } };
      }}
    />
  );
}
