'use client';

import { CalculatorShell } from '@/shells';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SubnetCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.network}
      resultTitle={s.subnet}
      compute={calculate}
    />
  );
}
