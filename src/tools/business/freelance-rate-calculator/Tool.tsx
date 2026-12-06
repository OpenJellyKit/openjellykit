'use client';

import { CalculatorShell } from '@/shells';
import { freelanceReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function FreelanceRateCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={freelanceReadout}
    />
  );
}
