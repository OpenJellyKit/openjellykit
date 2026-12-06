'use client';

import { CalculatorShell } from '@/shells';
import { ctrReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CtrCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={ctrReadout}
    />
  );
}
