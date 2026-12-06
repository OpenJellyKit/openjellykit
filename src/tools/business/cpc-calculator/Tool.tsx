'use client';

import { CalculatorShell } from '@/shells';
import { cpcReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CpcCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={cpcReadout}
    />
  );
}
