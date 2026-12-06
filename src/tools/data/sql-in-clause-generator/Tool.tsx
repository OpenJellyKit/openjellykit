'use client';

import { TextTransformShell } from '@/shells';
import { buildInClause } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SqlInClauseGenerator() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.resultLabel, filename: 'in-clause.sql', mime: 'application/sql' }}
      transform={(input, options) => {
        const { output, summary } = buildInClause(input, options);
        return { output, notice: { tone: 'ok', text: summary } };
      }}
    />
  );
}
