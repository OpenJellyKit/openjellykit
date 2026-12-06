'use client';

import { CalculatorShell } from '@/shells';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RomanNumeralConverter() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.convert}
      resultTitle={s.result}
      compute={calculate}
    />
  );
}
