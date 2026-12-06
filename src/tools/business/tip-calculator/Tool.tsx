'use client';

import { CalculatorShell } from '@/shells';
import { tipReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function TipCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={tipReadout}
    />
  );
}
