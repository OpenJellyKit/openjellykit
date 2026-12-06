'use client';

import { CalculatorShell } from '@/shells';
import { costReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ElectricityCostCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={costReadout}
    />
  );
}
