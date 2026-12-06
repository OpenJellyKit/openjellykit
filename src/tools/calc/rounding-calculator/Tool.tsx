'use client';

import { CalculatorShell } from '@/shells';
import { roundingReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RoundingCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={roundingReadout}
    />
  );
}
