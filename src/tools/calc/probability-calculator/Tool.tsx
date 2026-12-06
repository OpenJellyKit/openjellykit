'use client';

import { CalculatorShell } from '@/shells';
import { probabilityReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ProbabilityCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.inputTitle}
      resultTitle={s.resultTitle}
      compute={probabilityReadout}
    />
  );
}
