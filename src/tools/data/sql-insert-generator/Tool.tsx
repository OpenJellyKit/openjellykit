'use client';

import { TextTransformShell } from '@/shells';
import { generateInserts } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SqlInsertGenerator() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.resultLabel, filename: 'insert.sql', mime: 'application/sql' }}
      transform={async (input, options) => {
        const { output, summary } = await generateInserts(input, options);
        return { output, notice: { tone: 'ok', text: summary } };
      }}
    />
  );
}
