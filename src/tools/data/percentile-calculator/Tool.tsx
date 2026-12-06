'use client';

import { CalculatorShell } from '@/shells';
import { percentileCalculation } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PercentileCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      persist="none"
      compute={percentileCalculation}
    />
  );
}
