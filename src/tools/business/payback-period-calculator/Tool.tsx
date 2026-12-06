'use client';

import { CalculatorShell } from '@/shells';
import { paybackReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PaybackPeriodCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={paybackReadout}
    />
  );
}
