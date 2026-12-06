'use client';

import { CalculatorShell } from '@/shells';
import { branchReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function GitBranchNameGenerator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={branchReadout}
    />
  );
}
