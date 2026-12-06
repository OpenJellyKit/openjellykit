'use client';

import { CalculatorShell } from '@/shells';
import { depreciationReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function DepreciationCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.asset}
      resultTitle={s.schedule}
      compute={depreciationReadout}
    />
  );
}
