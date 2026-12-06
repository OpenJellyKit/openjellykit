'use client';

import { CalculatorShell } from '@/shells';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function BigNumberCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      layout="stack"
      formTitle={s.input}
      resultTitle={s.result}
      compute={calculate}
    />
  );
}
