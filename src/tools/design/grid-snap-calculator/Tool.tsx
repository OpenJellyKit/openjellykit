'use client';

import { CalculatorShell } from '@/shells';
import { snapReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function GridSnapCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={snapReadout}
    />
  );
}
