'use client';

import { CalculatorShell } from '@/shells';
import { gcdLcmReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function GcdLcmCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.inputTitle}
      resultTitle={s.resultTitle}
      compute={gcdLcmReadout}
    />
  );
}
