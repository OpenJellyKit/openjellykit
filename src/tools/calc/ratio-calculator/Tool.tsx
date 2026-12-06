'use client';

import { CalculatorShell } from '@/shells';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RatioCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.ratio}
      resultTitle={s.result}
      compute={calculate}
    />
  );
}
