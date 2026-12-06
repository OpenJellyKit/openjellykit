'use client';

import { CalculatorShell } from '@/shells';
import { proportionReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ProportionCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.proportion}
      resultTitle={s.answer}
      compute={proportionReadout}
    />
  );
}
