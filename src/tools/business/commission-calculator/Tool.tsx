'use client';

import { CalculatorShell } from '@/shells';
import { commissionReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CommissionCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={commissionReadout}
    />
  );
}
