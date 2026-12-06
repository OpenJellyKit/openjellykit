'use client';

import { CalculatorShell } from '@/shells';
import { deviationReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function StandardDeviationCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      persist="none"
      compute={deviationReadout}
    />
  );
}
