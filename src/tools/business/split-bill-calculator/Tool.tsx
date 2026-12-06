'use client';

import { CalculatorShell } from '@/shells';
import { splitReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SplitBillCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={splitReadout}
    />
  );
}
