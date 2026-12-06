'use client';

import { CalculatorShell } from '@/shells';
import { revenueReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RevenueCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={revenueReadout}
    />
  );
}
