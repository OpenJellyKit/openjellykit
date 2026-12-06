'use client';

import { CalculatorShell } from '@/shells';
import { exponentReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ExponentRootCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.inputTitle}
      resultTitle={s.resultTitle}
      compute={exponentReadout}
    />
  );
}
