'use client';

import { CalculatorShell } from '@/shells';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function BitwiseCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.input}
      resultTitle={s.result}
      compute={calculate}
    />
  );
}
