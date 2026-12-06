'use client';

import { CalculatorShell } from '@/shells';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function DurationCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.durations}
      resultTitle={s.total}
      compute={(values) => calculate(values)}
    />
  );
}
