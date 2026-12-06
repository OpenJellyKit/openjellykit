'use client';

import { CalculatorShell } from '@/shells';
import { factorialReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function FactorialCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.inputTitle}
      resultTitle={s.resultTitle}
      compute={factorialReadout}
    />
  );
}
