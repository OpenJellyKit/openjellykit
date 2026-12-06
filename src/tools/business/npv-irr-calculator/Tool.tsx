'use client';

import { CalculatorShell } from '@/shells';
import { npvReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function NpvIrrCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.investment}
      resultTitle={s.results}
      compute={npvReadout}
    />
  );
}
