'use client';

import { CalculatorShell } from '@/shells';
import { commitReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ConventionalCommitBuilder() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      persist="none"
      compute={commitReadout}
    />
  );
}
