'use client';

import { CalculatorShell } from '@/shells';
import { primeReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PrimeChecker() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.inputTitle}
      resultTitle={s.resultTitle}
      compute={primeReadout}
    />
  );
}
