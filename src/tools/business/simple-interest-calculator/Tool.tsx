'use client';

import { CalculatorShell } from '@/shells';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SimpleInterestCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={calculate}
    />
  );
}
