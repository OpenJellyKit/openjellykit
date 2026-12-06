'use client';

import { CalculatorShell } from '@/shells';
import { breakEvenReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function BreakEvenCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={breakEvenReadout}
    />
  );
}
