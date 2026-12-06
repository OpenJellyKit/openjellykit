'use client';

import { CalculatorShell } from '@/shells';
import { fractionReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function FractionCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.calculation}
      resultTitle={s.result}
      compute={fractionReadout}
    />
  );
}
