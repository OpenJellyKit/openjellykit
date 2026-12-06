'use client';

import { CalculatorShell } from '@/shells';
import { roasReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RoasCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={roasReadout}
    />
  );
}
