'use client';

import { CalculatorShell } from '@/shells';
import { cpmReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CpmCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={cpmReadout}
    />
  );
}
